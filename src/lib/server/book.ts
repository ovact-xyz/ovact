import "server-only";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, toEventSelector } from "viem";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { MARKETS } from "@/config/markets.generated";
import { BOOK_ABI } from "@/lib/abi";
import { roundIndexAt, rowsToRounds } from "@/lib/engine/bars";
import { scanBack } from "@/lib/logscan";
import { headBlock, logReader, rpcBatch } from "@/lib/server/chainread";
import { history } from "@/lib/server/rounds";

/*
 * The public side of OvactPaperBook: every run's state read live (getRun), the book's tallies, and the transaction of each
 * commit and settlement from the contract's own events. For an expired open run the server also names the feed round that was
 * current at expiry (from the Chainlink history it already holds); the contract re-checks that round itself on settle.
 */

export const TOPIC_COMMITTED = toEventSelector(
  "RunCommitted(uint256,address,uint256,address,uint80,uint256,uint256,uint256,uint256,uint64,uint16,uint32,uint32,bytes32)",
);
export const TOPIC_SETTLED = toEventSelector("RunSettled(uint256,address,uint256,uint80,uint256,int256,int256,uint256,address)");

export type Tally = { runs: number; settled: number; hedgeAhead: number; putPaid: number; sumHold: string; sumHedged: string };

export type BookRun = {
  id: number;
  author: string;
  notebook: number;
  status: "open" | "expired" | "settled";
  market: string | null;
  feed: string;
  entryRound: string;
  committedAt: number;
  expiry: number;
  strikeBps: number;
  premiumBps: number;
  sigmaBps: number;
  rateBps: number;
  entryPrice: string;
  strike: string;
  premium: string;
  units: string;
  capital: string;
  configHash: string;
  settleRound: string;
  settleUpdatedAt: number;
  settlePrice: string;
  holdResult: string;
  hedgedResult: string;
  payout: string;
  settledBy: string;
  commitTx: string | null;
  settleTx: string | null;
  /** For an expired open run: the round current at expiry, as far as the server's history shows. */
  settleHint: { roundId: string; price: string; updatedAt: number } | null;
};

export type BookView = {
  deployed: boolean;
  address: string | null;
  count: number;
  notebooks: number;
  tally: Tally | null;
  runs: BookRun[];
  scanned: { from: number; to: number; gaps: [number, number][] } | null;
  readAt: number;
};

const call = (fn: string, args: unknown[] = []) => ({
  method: "eth_call",
  params: [{ to: CONTRACTS.book, data: encodeFunctionData({ abi: BOOK_ABI, functionName: fn, args } as never) }, "latest"],
});
const dec = (fn: string, x: unknown) => (typeof x === "string" && x.length > 2 ? decodeFunctionResult({ abi: BOOK_ABI, functionName: fn, data: x as `0x${string}` } as never) : null);

function tallyOf(t: unknown): Tally | null {
  if (!t || typeof t !== "object") return null;
  const v = t as Record<string, bigint | number>;
  return { runs: Number(v.runs), settled: Number(v.settled), hedgeAhead: Number(v.hedgeAhead), putPaid: Number(v.putPaid), sumHold: String(v.sumHold), sumHedged: String(v.sumHedged) };
}

const marketOfFeed = (feed: string) => MARKETS.find((m) => m.feed.toLowerCase() === feed.toLowerCase()) ?? null;

/** The round that was current at `t` for a market, from the server's Chainlink history (snapshot + live top-up). */
export async function roundAt(marketId: string, t: number) {
  const h = await history(marketId);
  if (!h) return null;
  const rounds = rowsToRounds(h.rounds);
  const k = roundIndexAt(rounds, t);
  if (k < 0) return null;
  const row = h.rounds[k];
  return { roundId: ((BigInt(h.phase) << 64n) | BigInt(row[0])).toString(), price: row[1], updatedAt: row[2], latestKnown: k === rounds.length - 1, complete: h.complete };
}

export async function readBook(limit = 60): Promise<BookView> {
  if (!bookLive()) return { deployed: false, address: null, count: 0, notebooks: 0, tally: null, runs: [], scanned: null, readAt: Date.now() };
  const head = await rpcBatch<unknown>([call("runCount"), call("bookTally"), call("notebookCount"), { method: "eth_getBlockByNumber", params: ["latest", false] }]);
  // "Expired" is decided by the chain's clock (what settle() checks), not this server's.
  const blk = head[3] as { timestamp?: string } | null;
  const now = blk?.timestamp ? Number(BigInt(blk.timestamp)) : Math.floor(Date.now() / 1000);
  const count = Number(dec("runCount", head[0]) ?? 0);
  const tally = tallyOf(dec("bookTally", head[1]));
  const notebooks = Number(dec("notebookCount", head[2]) ?? 0);
  const ids: number[] = [];
  for (let i = count; i >= 1 && ids.length < limit; i--) ids.push(i);
  const raw: unknown[] = [];
  for (let i = 0; i < ids.length; i += 20) raw.push(...(await rpcBatch<unknown>(ids.slice(i, i + 20).map((id) => call("getRun", [BigInt(id)])))));

  // Transactions from the events (whole history since deployment; gaps reported).
  const txOf = new Map<string, string>();
  let scanned: BookView["scanned"] = null;
  try {
    const top = await headBlock();
    const scan = await scanBack(logReader({ address: CONTRACTS.book, topics: [[TOPIC_COMMITTED, TOPIC_SETTLED]] }), Math.max(0, CONTRACTS.block), top, { maxCalls: 24 });
    for (const l of scan.logs) {
      try {
        const ev = decodeEventLog({ abi: BOOK_ABI, data: l.data as `0x${string}`, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] });
        const id = String((ev.args as unknown as { runId: bigint }).runId);
        txOf.set(`${ev.eventName}:${id}`, l.transactionHash);
      } catch {
        // not one of ours
      }
    }
    scanned = { from: scan.fromBlock, to: scan.toBlock, gaps: scan.gaps };
  } catch {
    scanned = null;
  }

  const runs: BookRun[] = [];
  for (let i = 0; i < ids.length; i++) {
    const r = dec("getRun", raw[i]) as unknown as Record<string, unknown> | null;
    if (!r) continue;
    const status = Number(r.status) === 2 ? "settled" : Number(r.expiry) <= now ? "expired" : "open";
    const feed = String(r.feed).toLowerCase();
    const m = marketOfFeed(feed);
    let settleHint: BookRun["settleHint"] = null;
    if (status === "expired" && m) {
      const at = await roundAt(m.id, Number(r.expiry)).catch(() => null);
      if (at) settleHint = { roundId: at.roundId, price: at.price, updatedAt: at.updatedAt };
    }
    runs.push({
      id: ids[i],
      author: String(r.author).toLowerCase(),
      notebook: Number(r.notebook),
      status,
      market: m?.id ?? null,
      feed,
      entryRound: String(r.entryRound),
      committedAt: Number(r.committedAt),
      expiry: Number(r.expiry),
      strikeBps: Number(r.strikeBps),
      premiumBps: Number(r.premiumBps),
      sigmaBps: Number(r.sigmaBps),
      rateBps: Number(r.rateBps),
      entryPrice: String(r.entryPrice),
      strike: String(r.strike),
      premium: String(r.premium),
      units: String(r.units),
      capital: String(r.capital),
      configHash: String(r.configHash),
      settleRound: String(r.settleRound),
      settleUpdatedAt: Number(r.settleUpdatedAt),
      settlePrice: String(r.settlePrice),
      holdResult: String(r.holdResult),
      hedgedResult: String(r.hedgedResult),
      payout: String(r.payout),
      settledBy: String(r.settledBy).toLowerCase(),
      commitTx: txOf.get(`RunCommitted:${ids[i]}`) ?? null,
      settleTx: txOf.get(`RunSettled:${ids[i]}`) ?? null,
      settleHint,
    });
  }
  return { deployed: true, address: CONTRACTS.book, count, notebooks, tally, runs, scanned, readAt: Date.now() };
}
