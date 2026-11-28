import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encodeAbiParameters } from "viem";
import { encodedArgs, verifyDeployment } from "./verify-lib.mjs";

const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const BOOK = A(0xb00c);
const TX1 = `0x${"ab".repeat(32)}`;
const FEEDS = [A(1), A(2)];
const AGES = [86400, 345600];
const R = ART.OvactPaperBook;
const listed = (list) => encodeAbiParameters([{ type: "address[]" }], [list]);

function chain(over = {}) {
  const codes = { [BOOK]: R.runtime, ...over.codes };
  const input = over.input ?? R.creation + encodedArgs(FEEDS, AGES);
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1237";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") return over.listed ?? listed(FEEDS);
    if (method === "eth_getTransactionByHash") return params[0] === TX1 ? { input, to: over.to ?? null } : null;
    if (method === "eth_getTransactionReceipt") return params[0] === TX1 ? { status: over.status ?? "0x1", contractAddress: over.created ?? BOOK } : null;
    throw new Error(`unexpected ${method}`);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ book: BOOK, bookTx: TX1, feeds: FEEDS, maxAges: AGES, rpc: chain(over), ART, ...args });

test("a true deployment matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
});

test("wrong chain, wrong code, other feed list or no tx fail", async () => {
  assert.equal((await run({ chainId: "0x1" })).ok, false);
  assert.equal((await run({ codes: { [BOOK]: "0x6000" } })).ok, false);
  assert.equal((await run({ listed: listed([A(1)]) })).ok, false);
  assert.equal((await run({}, { bookTx: undefined })).ok, false);
});

test("a creation tx that failed, created another address, had a recipient or other arguments fails", async () => {
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({ created: A(7) })).ok, false);
  assert.equal((await run({ to: A(7) })).ok, false);
  assert.equal((await run({ input: R.creation + encodedArgs(FEEDS, [1, 1]) })).ok, false);
});
