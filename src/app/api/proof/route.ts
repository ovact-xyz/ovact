import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, bookLive } from "@/config/contracts";
import { BOOK_FEEDS } from "@/config/feeds";
import { MARKETS, MARKETS_RESOLVED_AT } from "@/config/markets.generated";
import { allowPublic, tooMany } from "@/lib/guard";
import { readBook } from "@/lib/server/book";
import { ok } from "@/lib/server/respond";
import { latestAll } from "@/lib/server/rounds";
import { readSnapshot } from "@/lib/server/snapshot";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/proof — what this deployment can show right now, read live: chain id and head block, the paper book's address and its
 * run/settlement counts from chain, the feeds it uses with their latest rounds, the token address, and the source commit.
 * Anything not live says so.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  const [snap, latest, book] = await Promise.all([
    readSnapshot().catch(() => null),
    latestAll().catch(() => null),
    bookLive() ? readBook(0).catch(() => null) : Promise.resolve(null),
  ]);
  return ok(
    {
      project: BRAND.name,
      chain: { id: CHAIN.id, name: CHAIN.name, headBlock: snap?.block ?? null, headTime: snap?.time ?? null, explorer: CHAIN.explorer },
      contract: bookLive()
        ? {
            name: CONTRACT_NAME,
            address: CONTRACTS.book,
            deployBlock: CONTRACTS.block,
            deployTx: CONTRACTS.tx || null,
            explorer: `${CHAIN.explorer}/address/${CONTRACTS.book}`,
            hasCode: snap?.bookCode ?? null,
            runtimeMatchesSource: snap?.bookRuntimeMatch ?? null,
            verify: `npm run verify-deployment -- --book ${CONTRACTS.book} --book-tx ${CONTRACTS.tx}`,
            runsCommitted: book?.count ?? null,
            runsSettled: book?.tally?.settled ?? null,
            notebooks: book?.notebooks ?? null,
          }
        : { name: CONTRACT_NAME, address: null, status: "not deployed yet" },
      feeds: BOOK_FEEDS.map((f) => {
        const m = MARKETS.find((x) => x.id === f.id)!;
        const l = latest?.rows.find((r) => r.id === f.id);
        return { market: f.id, feed: f.feed, description: m.feedDescription, maxAgeSeconds: f.maxAge, latest: l && !("error" in l) ? { roundId: l.roundId, answer: l.answer, updatedAt: l.updatedAt } : null };
      }),
      marketsResolvedAtBlock: MARKETS_RESOLVED_AT,
      token: { ticker: BRAND.ticker, address: TOKEN.isLive ? BRAND.ca : null, status: TOKEN.isLive ? "live" : "not launched (TBA)" },
      source: { commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_COMMIT || null, repository: hasGithub ? BRAND.github : null },
      model: { premium: "Black-Scholes European put, model version 1", execution: "paper only, no venue, no real money" },
      readAt: Date.now(),
    },
    10,
  );
}
