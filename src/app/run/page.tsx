import type { Metadata } from "next";
import { MARKETS } from "@/config/markets.generated";
import { forwardPlan } from "@/lib/engine/forward";
import { configFromParams } from "@/lib/engine/params";
import { presetConfig } from "@/lib/engine/run";
import { rowsToRounds } from "@/lib/engine/bars";
import { history } from "@/lib/server/rounds";
import { runFor } from "@/lib/server/runs";
import { unixNow } from "@/lib/time";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";
import { RunApp, type MarketChoice } from "@/components/run/RunApp";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const metadata: Metadata = pageMeta({
  path: "/run",
  title: "Run the Protective Put agent | Ovact",
  description: "Pick an underlying, a strike, a tenor and virtual capital. The rule-based agent runs over real Chainlink prices and logs every decision next to holding alone. Simulated, paper only.",
});

export default async function RunPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
  const now = unixNow();
  const parsed = configFromParams(q, now);
  const config = "config" in parsed ? parsed.config : presetConfig(now);
  const payload = await runFor(config);
  const h = await history(config.market);
  const markets: MarketChoice[] = await Promise.all(
    MARKETS.map(async (m) => {
      const hh = m.id === config.market ? h : await history(m.id);
      return { id: m.id, label: m.label, kind: m.kind, feed: m.feed, description: m.feedDescription, first: hh?.rounds[0]?.[2] ?? 0 };
    }),
  );
  const m = MARKETS.find((x) => x.id === config.market)!;
  const plan = h ? forwardPlan(rowsToRounds(h.rounds), config, m.kind === "stock", now) : null;
  const result = "error" in parsed ? { ok: false as const, error: parsed.error } : payload.result;
  return (
    <>
      <PageHead
        kicker="One evaluation page · simulated"
        title="Run the agent. Read every decision."
        lead={
          <>
            A rule-based Protective Put agent buys the underlying, adds a put when its rules allow, and writes down why at every step: the rule,
            the Chainlink round, the inputs and the cost, next to simply holding. Change any setting and run it again.
          </>
        }
      />
      <section className="pb-28">
        <div className="wrap-wide">
          <RunApp markets={markets} initial={{ config, result: result.ok ? result : result, market: payload.market, source: payload.source, plan }} />
        </div>
      </section>
    </>
  );
}
