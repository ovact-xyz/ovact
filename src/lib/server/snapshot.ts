import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { ETH_USD_FEED } from "@/config/chainfacts";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { FEED_ABI } from "@/lib/abi";
import { rpcBatch } from "@/lib/server/chainread";
import { runtimeMatches } from "@/lib/codematch";
import artifacts from "@/lib/contracts/artifacts.json";

/* Light live facts for every page: head block and its time, average block time over the last 100,000 blocks, gas price,
 * Chainlink ETH/USD, and whether the paper book has code. */

export type ChainSnapshot = {
  block: number | null;
  time: number | null;
  blockSeconds: number | null;
  gasPriceWei: string | null;
  ethUsd: { price: number; updatedAt: number; feed: string } | null;
  bookCode: boolean | null;
  /** The book's code on chain equals the runtime in src/lib/contracts/artifacts.json (null: not deployed or not read). */
  bookRuntimeMatch: boolean | null;
  readAt: number;
};

const SPAN = 100_000;

export async function readSnapshot(): Promise<ChainSnapshot> {
  const head = await rpcBatch<unknown>([{ method: "eth_getBlockByNumber", params: ["latest", false] }]).catch(() => [null]);
  const blk = head[0] as { number?: string; timestamp?: string } | null;
  const n = blk?.number ? Number(BigInt(blk.number)) : null;
  const calls = [
    { method: "eth_gasPrice", params: [] },
    { method: "eth_call", params: [{ to: ETH_USD_FEED, data: encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" }) }, "latest"] },
    { method: "eth_getBlockByNumber", params: [`0x${Math.max(0, (n ?? SPAN) - SPAN).toString(16)}`, false] },
    { method: "eth_getCode", params: [bookLive() ? CONTRACTS.book : ETH_USD_FEED, "latest"] },
  ];
  const r = await rpcBatch<unknown>(calls).catch(() => calls.map(() => null));
  const time = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
  let ethUsd: ChainSnapshot["ethUsd"] = null;
  try {
    if (typeof r[1] === "string" && r[1].length > 2) {
      const [, answer, , updatedAt] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: r[1] as `0x${string}` });
      if (answer > 0n) ethUsd = { price: Number(answer) / 1e8, updatedAt: Number(updatedAt), feed: ETH_USD_FEED };
    }
  } catch {
    ethUsd = null;
  }
  const old = n !== null ? (r[2] as { timestamp?: string } | null) : null;
  const blockSeconds = time !== null && old?.timestamp ? (time - Number(BigInt(old.timestamp))) / SPAN : null;
  const has = (x: unknown) => typeof x === "string" && x.length > 2;
  return {
    block: n,
    time,
    blockSeconds,
    gasPriceWei: typeof r[0] === "string" ? BigInt(r[0]).toString() : null,
    ethUsd,
    bookCode: bookLive() ? has(r[3]) : null,
    bookRuntimeMatch: bookLive() ? runtimeMatches(r[3], artifacts.contracts.OvactPaperBook.runtime) : null,
    readAt: Date.now(),
  };
}
