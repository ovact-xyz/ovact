import type { Metadata } from "next";
import Link from "next/link";
import { BRAND, CHAIN, explorerAddress } from "@/config/brand";
import { bookLive, CONTRACTS } from "@/config/contracts";
import { BOOK_FEEDS } from "@/config/feeds";
import { MARKETS, MARKETS_RESOLVED_AT } from "@/config/markets.generated";
import { JsonLd } from "@/components/JsonLd";
import { PageHead } from "@/components/site/PageHead";
import { Tag } from "@/components/site/Kicker";
import { RULES, type RuleId } from "@/lib/engine/run";
import { latestAll } from "@/lib/server/rounds";
import { faqLd, pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMeta({
  path: "/method",
  title: "Method: model, rules, data and limits | Ovact",
  description: "How the Protective Put agent decides, how premiums are modelled with Black-Scholes, where prices come from on Robinhood Chain, how forward tests settle, and what is not built.",
});

const FAQ = [
  { q: "Is this real money?", a: "No. Every run is paper: virtual capital, modelled premiums, no venue and no orders. The forward-test contract holds no funds and cannot move any." },
  { q: "Can an agent trade for me?", a: "No. The agent is rule-based code that writes a decision log. Real-money execution is a Concept for a later stage, only after a venue integration exists and has been tested." },
  { q: "What is a modelled premium?", a: "The price of the put computed with the Black-Scholes formula from inputs shown on the page: price, strike, days, volatility and rate. It is not a quote; a real market could price the same put higher or lower." },
  { q: "Does a good run mean the strategy works?", a: "No. A run over past prices shows how the rules behaved on one price path. It does not predict future results. That is why forward tests exist: they are committed before the outcome is known." },
  { q: "Does any AI decide?", a: "No language model is involved. The agent is a fixed set of rules (R1 to R8) and the same inputs always give the same log." },
  { q: `Do I need ${BRAND.symbol} to use this?`, a: "No. Runs, the decision log, the model and forward tests work without the token." },
];

export default async function MethodPage() {
  const latest = await latestAll().catch(() => null);
  const ids = Object.keys(RULES) as RuleId[];
  return (
    <>
      <JsonLd data={faqLd(FAQ)} />
      <PageHead kicker="Method" title="How a run decides, and what it does not claim." lead="Everything the agent does is a rule you can read, every price is a Chainlink round you can re-read, and every premium is a formula with visible inputs." />
      <div className="wrap grid grid-cols-1 gap-6 pb-28">
        <section className="panel" id="rules">
          <div className="panel-title">
            <h2 className="h3">The agent&apos;s rules</h2>
            <Tag kind="proto" />
          </div>
          <ul className="rules-list">
            {ids.map((id) => (
              <li key={id}>
                <span className="rulechip justify-center">{id}</span>
                <span>
                  <b>{RULES[id].name}.</b> {RULES[id].text}
                </span>
              </li>
            ))}
          </ul>
          <p className="fine mt-4">
            One check a day at 21:00 UTC (after the US cash session; weekdays only for stock feeds). Realised volatility = standard deviation of
            daily log returns over the lookback, annualised with 365 days (ETH) or 252 trading days (stocks).
          </p>
        </section>

        <section className="panel" id="model">
          <div className="panel-title">
            <h2 className="h3">Premium model v1</h2>
            <Tag kind="sim">Modelled, not quoted</Tag>
          </div>
          <p className="m-0">Black-Scholes price of a European put, no dividends, constant volatility and rate:</p>
          <pre className="note mono mt-3 overflow-x-auto text-[13px] leading-relaxed text-[var(--ink)]">
{`P = K·e^(−rT)·N(−d2) − S·N(−d1)
d1 = (ln(S/K) + (r + σ²/2)·T) / (σ·√T)
d2 = d1 − σ·√T
S price · K strike · T days/365 · r rate · σ volatility`}
          </pre>
          <p className="small mt-3">
            For a forward test the premium is stored as basis points of the entry price, rounded up, together with σ and r in basis points, so
            anyone can recompute it from the stored run. The forward page shows &quot;matches model v1&quot; when it does.
          </p>
          <p className="small mt-2">
            Not modelled: venue fees, bid/ask spreads, early exercise, dividends or stock-token multiplier changes, volatility smiles, liquidity.
            Real options on these underlyings may not exist on {CHAIN.name} at all.
          </p>
        </section>

        <section className="panel" id="data">
          <div className="panel-title">
            <h2 className="h3">Where prices come from</h2>
            <Tag kind="live">Read live</Tag>
          </div>
          <div className="tblwrap">
            <table className="tbl" data-testid="feeds-table">
              <thead>
                <tr>
                  <th>Market</th>
                  <th>Chainlink feed</th>
                  <th>Latest answer</th>
                  <th>Updated</th>
                  <th>Book max age</th>
                </tr>
              </thead>
              <tbody>
                {MARKETS.map((m) => {
                  const l = latest?.rows.find((r) => r.id === m.id);
                  const ok = l && !("error" in l);
                  return (
                    <tr key={m.id}>
                      <td className="ink">
                        {m.id} · {m.label}
                      </td>
                      <td>
                        <a className="link mono" href={explorerAddress(m.feed)} target="_blank" rel="noreferrer">
                          {m.feedDescription}
                        </a>
                      </td>
                      <td className="ink num">{ok ? `$${(Number(l.answer) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "not read"}</td>
                      <td className="num">{ok ? new Date(l.updatedAt * 1000).toISOString().slice(0, 16).replace("T", " ") : "—"}</td>
                      <td className="num">{Math.round((BOOK_FEEDS.find((f) => f.id === m.id)?.maxAge ?? 0) / 3600)} h</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="fine mt-3">
            Feeds proven on {CHAIN.name} at block {MARKETS_RESOLVED_AT.toLocaleString("en-US")} (description, 8 decimals, a live round). Stock
            feeds follow US market hours and stand still at weekends; stock tokens are tokens on {CHAIN.name}, not shares. Read at{" "}
            {latest ? new Date(latest.readAt).toISOString().slice(11, 19) : "—"} UTC.
          </p>
        </section>

        <section className="panel" id="book">
          <div className="panel-title">
            <h2 className="h3">How a forward test settles</h2>
            <Tag kind={bookLive() ? "proto" : "concept"}>{bookLive() ? "Contract live" : "Contract not deployed yet"}</Tag>
          </div>
          <ol className="m-0 grid grid-cols-1 gap-2 pl-5">
            <li>commit(): the book checks the feed is one of its fixed feeds, the strike (50–120%), tenor (1–365 days), premium (above zero, at least intrinsic, at most the strike) and that the latest round is fresh, then reads the entry price itself.</li>
            <li>After expiry, anyone calls settle(run, round). The round must be the one current at expiry: published at or before expiry and at or after the entry round, while the next round was published after expiry (or does not exist yet, or the feed moved to a new phase after expiry).</li>
            <li>The book computes held-alone and held-with-the-put results with OvactPayoffMath and adds them to the author&apos;s, the notebook&apos;s and the whole book&apos;s tallies. Runs can never be edited or cancelled.</li>
          </ol>
          <p className="small mt-3">
            No owner, admin, fee, upgrade or payable function. checkCommit() and checkSettle() return reason bits so refusals are shown before a
            wallet opens.{" "}
            {bookLive() ? (
              <a className="link" href={explorerAddress(CONTRACTS.book)} target="_blank" rel="noreferrer">
                Contract on the explorer
              </a>
            ) : null}
          </p>
        </section>

        <section className="panel" id="concept">
          <div className="panel-title">
            <h2 className="h3">Not built (Concept)</h2>
            <Tag kind="concept" />
          </div>
          <ul className="m-0 grid grid-cols-1 gap-1 pl-5">
            <li>Real-money execution through an options venue, only after an integration exists and has been tested.</li>
            <li>Other strategies (covered call, collar, cash-secured put) and several scenarios side by side.</li>
            <li>Historical option quotes: none are available on {CHAIN.name}, so premiums stay modelled.</li>
            <li>Token features (see the token page).</li>
          </ul>
        </section>

        <section className="panel" id="faq">
          <h2 className="h3">Questions</h2>
          <div className="mt-4 grid grid-cols-1 gap-4">
            {FAQ.map((f) => (
              <div key={f.q}>
                <h3 className="ink text-[17px]">{f.q}</h3>
                <p className="small m-0 mt-1">{f.a}</p>
              </div>
            ))}
          </div>
          <p className="fine mt-6">
            Machine-readable: <a className="link" href="/api/proof">/api/proof</a> · <a className="link" href="/api/run">/api/run</a> ·{" "}
            <a className="link" href="/api/latest">/api/latest</a> · <a className="link" href="/llms.txt">llms.txt</a> ·{" "}
            <Link className="link" href="/run">the run page</Link>
          </p>
        </section>
      </div>
    </>
  );
}
