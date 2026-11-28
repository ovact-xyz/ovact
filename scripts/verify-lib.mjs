// Checks behind scripts/verify-deployment.mjs, free of I/O so they can be tested with a fake chain.
//
// How it decides that an address runs this repository's OvactPaperBook:
//   - Runtime code is compared byte for byte with src/lib/contracts/artifacts.json (the contract has no immutables;
//     `npm run contracts:artifacts -- --check` proves the file is a fresh forge build).
//   - The creation transaction is required (no tx => FAIL, never MATCH). It must have succeeded, created exactly the address
//     checked, have no recipient, and its input must be this build's creation code followed by exactly the expected constructor
//     arguments: the feed list and maximum ages in src/config/feeds.ts.
//   - listedFeeds() must return the same list, so the site and the contract agree on which feeds runs may use.
// Every check fails closed: an RPC error, an empty or malformed answer is a FAIL, never a skip.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { encodeAbiParameters, decodeAbiParameters } = require("viem");

export const CHAIN_ID = 4663;
export const NAME = "OvactPaperBook";
const SEL_LISTED = "0x678eaf99"; // listedFeeds()

const isAddr = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
const isHex = (v) => typeof v === "string" && /^0x([0-9a-fA-F]{2})*$/.test(v);
const isTx = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** ABI-encoded constructor arguments (no 0x). */
export function encodedArgs(feeds, maxAges) {
  return encodeAbiParameters([{ type: "address[]" }, { type: "uint32[]" }], [feeds, maxAges.map(Number)]).slice(2);
}

/** input: { book, bookTx, feeds, maxAges, rpc, ART, chainId? }. Returns { ok, lines }. */
export async function verifyDeployment({ book, bookTx, feeds, maxAges, rpc, ART, chainId = CHAIN_ID }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  const done = () => ({ ok: !failed, lines });
  const a = ART[NAME];
  if (!a) {
    fail("artifacts.json has no OvactPaperBook");
    return done();
  }
  try {
    const id = await rpc("eth_chainId", []);
    if (Number(BigInt(id)) !== chainId) {
      fail(`chain id ${id}, expected ${chainId}`);
      return done();
    }
    ok(`chain id ${chainId}`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!isAddr(book)) {
    fail("give --book <address>");
    return done();
  }
  try {
    const c = await rpc("eth_getCode", [book, "latest"]);
    if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${book}`);
    if (same(c, a.runtime)) ok(`${NAME} at ${book}: runtime matches this build byte for byte`);
    else fail(`${NAME} at ${book}: runtime differs from this build`);
  } catch (e) {
    fail(`${NAME}: ${e.message}`);
  }
  try {
    const r = await rpc("eth_call", [{ to: book, data: SEL_LISTED }, "latest"]);
    const [list] = decodeAbiParameters([{ type: "address[]" }], r);
    if (list.length === feeds.length && list.every((x, i) => same(x, feeds[i]))) ok(`listedFeeds() = the ${feeds.length} feeds in src/config/feeds.ts`);
    else fail("listedFeeds() differs from src/config/feeds.ts");
  } catch (e) {
    fail(`listedFeeds() unreadable: ${e.message}`);
  }
  if (!isTx(bookTx)) {
    fail(`${NAME}: no valid creation tx given; runtime alone is not a full match`);
    return done();
  }
  try {
    const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [bookTx]), rpc("eth_getTransactionReceipt", [bookTx])]);
    const want = (a.creation + encodedArgs(feeds, maxAges)).toLowerCase();
    if (!t || !rc) fail(`${NAME}: creation tx ${bookTx} not found`);
    else if (rc.status !== "0x1") fail(`${NAME}: creation tx failed`);
    else if (!same(rc.contractAddress, book)) fail(`${NAME}: tx created ${rc.contractAddress}, not ${book}`);
    else if (t.to) fail(`${NAME}: tx has a recipient, not a deployment`);
    else if (String(t.input).toLowerCase() === want) ok(`${NAME}: creation input is this build's code + the expected (feeds, maxAges) arguments`);
    else fail(`${NAME}: creation input differs from this build or its arguments`);
  } catch (e) {
    fail(`${NAME}: creation tx unreadable: ${e.message}`);
  }
  return done();
}
