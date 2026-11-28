import type { Metadata } from "next";
import Link from "next/link";
import { BRAND, CHAIN } from "@/config/brand";
import { bookLive, CONTRACTS } from "@/config/contracts";
import { Kicker, Tag } from "@/components/site/Kicker";
import { Roll } from "@/components/site/Roll";
import { ArrowUpRight } from "@/components/site/Icons";
import { HeroSlab } from "@/components/home/HeroSlab";
import { LivePrice } from "@/components/home/LivePrice";
import { LogSlider, type SlideStep } from "@/components/home/LogSlider";
import { MarkGlyph } from "@/components/site/Mark";
import { JsonLd } from "@/components/JsonLd";
import { presetConfig, RULES, type RuleId } from "@/lib/engine/run";
import { runFor } from "@/lib/server/runs";
import { unixNow } from "@/lib/time";
import { appLd, HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });
export const dynamic = "force-dynamic";

const WHY = [
  {
    k: "Rule that fired",
    t: "Every step names its rule",
    d: "Entry, calm gate, strike, premium model, budget breaker, expiry, roll. Each log line says which rule acted, or which rule held the agent back.",
    art: "arcs l",
  },
  {
    k: "Modelled, not quoted",
    t: "The premium shows its inputs",
    d: "Black-Scholes with the volatility, rate, strike and days printed next to the cost. Change any input and see the price move.",
    art: "bars",
  },
  {
    k: "Against holding alone",
    t: "Compared with doing nothing",
    d: "The same capital held without puts runs alongside, check by check, so the cost of the floor is never hidden behind one return number.",
    art: "arcs",
  },
];

const REVEAL =
  "A put is insurance with a price. Ovact shows the price, the rule that paid it, and what the holding did anyway, so a strategy is judged by its reasons and its costs, not by one number at the end.";

const FLIP = [
  { w: "Entry.", n: "The agent puts the virtual capital into the underlying at the Chainlink price of that check." },
  { w: "Hedge.", n: "If volatility is calm and the budget allows, it buys a put below the price and logs the modelled premium." },
  { w: "Expiry.", n: "The put pays strike minus price, or nothing. Then the agent decides whether to roll, and says why." },
];

export default async function Home() {
  const now = unixNow();
  const payload = await runFor(presetConfig(now)).catch(() => null);
  const run = payload?.result.ok ? payload.result : null;
  const slides: SlideStep[] = run
    ? run.steps
        .filter((s) => s.kind !== "wait" || run.steps.length < 6)
        .slice(0, 8)
        .map((s) => ({
          rule: s.rule,
          name: RULES[s.rule as RuleId].name,
          did: s.did,
          when: new Date(s.t * 1000).toISOString().slice(0, 10),
          round: s.roundId,
          price: `$${s.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
        }))
    : [];
  const ruleIds = Object.keys(RULES) as RuleId[];

  return (
    <>
      <JsonLd data={appLd} />
      {/* HERO */}
      <section className="hero" data-testid="hero">
        <div className="dotgrid" aria-hidden="true" />
        <div className="glow g1" aria-hidden="true" />
        <div className="wrap relative hero-in">
          <p className="kick m-0" style={{ "--k": 0 } as React.CSSProperties}>
            Rule-based · Paper only · {CHAIN.name}
          </p>
          <h1 className="h1 mx-auto mt-6 max-w-[860px]" style={{ "--k": 1 } as React.CSSProperties}>
            {BRAND.slogan}
          </h1>
          <p className="lead mx-auto mt-6 max-w-[620px]" style={{ "--k": 2 } as React.CSSProperties}>
            {BRAND.tagline} A Protective Put agent runs over real Chainlink prices and writes down every decision, its inputs and its
            cost, next to simply holding.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3" style={{ "--k": 3 } as React.CSSProperties}>
            <Link href="/run" className="btn light" data-testid="hero-run">
              <Roll text="Open the run" />
              <span className="arr">
                <ArrowUpRight size={14} />
              </span>
            </Link>
            <Link href="/method" className="btn dark">
              <Roll text="How it decides" />
            </Link>
          </div>
          <div style={{ "--k": 4 } as React.CSSProperties}>
            <LivePrice />
          </div>
        </div>
        <HeroSlab />
      </section>

      {/* WHY */}
      <section className="sec" id="why">
        <div className="wrap-wide">
          <div className="sec-head">
            <Kicker label="What a run shows" />
            <h2 className="h2 mt-5" data-reveal="">
              Every step has a reason.
            </h2>
            <p className="lead mt-6" data-reveal="" style={{ "--delay": "100ms" } as React.CSSProperties}>
              Options are hard to judge from a return figure. Strike, premium, expiry and the price path all pull in different
              directions. A run log keeps them apart.
            </p>
          </div>
          <div className="why mt-16">
            {WHY.map((c, i) => (
              <article key={c.t} className="card" data-reveal="" style={{ "--delay": `${i * 100}ms` } as React.CSSProperties} tabIndex={0}>
                <div className="art" aria-hidden="true">
                  {c.art === "bars" ? (
                    <div className="bars">
                      {Array.from({ length: 9 }, (_, k) => (
                        <span key={k} style={{ "--i": k } as React.CSSProperties} />
                      ))}
                    </div>
                  ) : (
                    <div className={c.art} />
                  )}
                </div>
                <div className="body">
                  <p className="kick m-0">{c.k}</p>
                  <h3 className="h3 mt-3">{c.t}</h3>
                  <p className="desc m-0">{c.d}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-12 text-center">
            <Link href="/run" className="btn dark">
              <Roll text="See a full run" />
            </Link>
          </div>
        </div>
      </section>

      {/* DECISION LOG SLIDER */}
      <section className="sec pt-0" id="log">
        <div className="wrap">
          <div className="sec-head mb-10">
            <Kicker label="From a real run" />
            <h2 className="h2 mt-5" data-reveal="">
              Read it like a lab notebook.
            </h2>
          </div>
          {slides.length ? (
            <LogSlider
              steps={slides}
              caption={`Steps of the preset run (ETH, last 90 days, 7% below, 30-day puts), computed from ${payload!.source.rounds.toLocaleString("en-US")} Chainlink ETH / USD rounds when this page was served. Simulated with modelled premiums.`}
            />
          ) : (
            <p className="note text-center">The run could not be computed right now: the feed history was not readable. Try the run page.</p>
          )}
        </div>
      </section>

      {/* STICKY FLIP */}
      <section className="flip" aria-label="Three moments in every run">
        <div className="flip-stick">
          <div className="flip-lines" aria-hidden="true" />
          <div className="glow g2" aria-hidden="true" />
          <div className="glow g3" aria-hidden="true" />
          <div className="relative text-center">
            <p className="kick m-0">Three moments in every run</p>
            <div className="giant ink flip-window mx-auto mt-6" aria-hidden="true">
              <div className="flip-words">
                {FLIP.map((f) => (
                  <span key={f.w}>{f.w}</span>
                ))}
              </div>
            </div>
            <div className="flip-notes lead mx-auto mt-6 max-w-[560px] px-4">
              {FLIP.map((f, i) => (
                <p key={f.w} className={`m-0 ${i === 0 ? "on" : ""}`}>
                  <span className="sr-only">{f.w} </span>
                  {f.n}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* TEXT REVEAL */}
      <section className="sec">
        <div className="wrap">
          <p className="reveal-text m-0 mx-auto max-w-[980px]">
            {REVEAL.split(" ").map((w, i) => (
              <span key={i} className="w">
                {w}{" "}
              </span>
            ))}
          </p>
        </div>
      </section>

      {/* AGENT SHEET */}
      <section className="sec pt-0" id="agent">
        <div className="wrap">
          <div className="sheet" data-reveal="">
            <div className="pic">
              <div className="flex items-center justify-between">
                <span className="kick">Agent sheet</span>
                <Tag kind="proto" />
              </div>
              <div className="grid place-items-center py-6 text-[var(--ink)]" aria-hidden="true">
                <MarkGlyph size={120} />
              </div>
              <Link href="/run" className="btn light sm self-start">
                <Roll text="Run this agent" />
                <span className="arr">
                  <ArrowUpRight size={12} />
                </span>
              </Link>
            </div>
            <div className="min-w-0 py-2 pr-2">
              <h2 className="h3">Protective Put agent</h2>
              <p className="mt-2 text-[var(--faint)]">Rule-based code. No language model decides anything. Paper only.</p>
              <ul className="rules-list mt-6">
                {ruleIds.map((id) => (
                  <li key={id}>
                    <span className="rulechip justify-center">{id}</span>
                    <span>
                      <b>{RULES[id].name}.</b> {RULES[id].text}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* FORWARD TESTS */}
      <section className="sec pt-0" id="forward">
        <div className="wrap">
          <div className="panel relative overflow-hidden text-center" data-reveal="">
            <div className="glow g1" aria-hidden="true" />
            <div className="relative">
              <Kicker label="Forward tests on chain" />
              <h2 className="h2 mx-auto mt-5 max-w-[760px]">Commit before you know the answer.</h2>
              <p className="lead mx-auto mt-5 max-w-[700px]">
                Backtests can be re-run until they look good. {bookLive() ? "In OvactPaperBook" : "Once OvactPaperBook is deployed,"} a run is
                committed before expiry, the contract reads the entry price from the Chainlink feed itself, and anyone settles it after
                expiry from the round that was current then. No funds, no cancel, every result counted.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Tag kind={bookLive() ? "proto" : "concept"}>{bookLive() ? `Live at ${CONTRACTS.book.slice(0, 8)}…` : "Contract not deployed yet"}</Tag>
                <Tag kind="sim">Paper only</Tag>
              </div>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link href="/forward" className="btn light">
                  <Roll text="See forward tests" />
                </Link>
                <Link href="/method#book" className="btn dark">
                  <Roll text="How settlement works" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
