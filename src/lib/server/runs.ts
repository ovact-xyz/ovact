import "server-only";
import { MARKETS } from "@/config/markets.generated";
import { rowsToRounds } from "@/lib/engine/bars";
import { runProtectivePut, type RunConfig } from "@/lib/engine/run";
import { history } from "@/lib/server/rounds";

/** Runs the agent on the server's Chainlink history (bundled snapshot + rounds read live since). */
export async function runFor(config: RunConfig) {
  const m = MARKETS.find((x) => x.id === config.market);
  const h = await history(config.market);
  if (!m || !h) throw new Error("unknown market");
  const rounds = rowsToRounds(h.rounds);
  const now = Math.floor(Date.now() / 1000);
  const result = runProtectivePut(rounds, config, m.kind === "stock", now);
  return {
    market: { id: m.id, label: m.label, kind: m.kind, feed: m.feed, description: m.feedDescription, phase: h.phase },
    source: { rounds: h.rounds.length, snapshotBlock: h.snapshotBlock, latestRound: h.latestRound, readAt: h.readAt, complete: h.complete, problem: h.problem ?? null },
    result,
  };
}
