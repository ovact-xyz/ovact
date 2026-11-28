import { explorerAddress } from "@/config/brand";
import { RULES, type RunResult } from "@/lib/engine/run";
import { Tag } from "@/components/site/Kicker";
import { hedgeNetText, proxyRoundId } from "@/lib/format";
import { RunChart } from "@/components/run/RunChart";

/* The evaluation of one run: totals next to holding alone, the chart, and the decision log with every rule and input. */

export type MarketInfo = { id: string; label: string; kind: string; feed: string; description: string; phase: number };
export type SourceInfo = { rounds: number; snapshotBlock: number; latestRound: number | null; readAt: number; complete: boolean; problem: string | null };

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number, d = 2) => `${n >= 0 ? "+" : ""}${n.toFixed(d)}%`;
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const tone = (n: number) => (n > 0.0001 ? "pos" : n < -0.0001 ? "neg" : "");

export function RunView({ run, market, source }: { run: RunResult; market: MarketInfo; source: SourceInfo }) {
  const t = run.totals;
  const diff = t.hedged - t.hold;
  // The entry step of this run, as anyone can re-read it on chain: getRoundData(proxy round id) on the feed proxy.
  const entry = run.steps[0];
  return (
    <div className="grid grid-cols-1 gap-6" data-testid="run-result">
      <div className="panel">
        <div className="panel-title">
          <div className="min-w-0">
            <p className="kick">Run evaluation · Protective Put agent</p>
            <h2 className="h3 mt-2">
              {market.label} ({market.id}) · {run.config.days} days from {new Date(run.config.start * 1000).toISOString().slice(0, 10)}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Tag kind="sim" />
            <Tag kind="live">Chainlink rounds</Tag>
          </div>
        </div>
        <div className="stats" data-testid="run-stats">
          <div className="stat">
            <div className="k">Held alone</div>
            <div className="v num" data-testid="stat-hold">{usd(t.hold)}</div>
            <div className={`s ${tone(t.holdPct)}`}>{pct(t.holdPct)} on {usd(run.config.capital)}</div>
          </div>
          <div className="stat">
            <div className="k">Held with the puts</div>
            <div className="v num" data-testid="stat-hedged">{usd(t.hedged)}</div>
            <div className={`s ${tone(t.hedgedPct)}`}>
              {pct(t.hedgedPct)} · {diff >= 0 ? "ahead of" : "behind"} holding by {usd(Math.abs(diff))}
            </div>
          </div>
          <div className="stat">
            <div className="k">Premiums paid (modelled)</div>
            <div className="v num">{usd(t.premiums)}</div>
            <div className="s">
              {t.puts} put{t.puts === 1 ? "" : "s"} · {t.daysHedged} of {t.daysChecked} days covered
            </div>
          </div>
          <div className="stat">
            <div className="k">Puts paid out</div>
            <div className="v num">{usd(t.payouts)}</div>
            <div className="s">{hedgeNetText(t.premiums, t.payouts)}</div>
          </div>
          <div className="stat">
            <div className="k">Largest drop, alone</div>
            <div className="v num">{t.holdMaxDrawdownPct.toFixed(1)}%</div>
            <div className="s">lowest value {usd(t.lowestHold)}</div>
          </div>
          <div className="stat">
            <div className="k">Largest drop, with puts</div>
            <div className="v num">{t.hedgedMaxDrawdownPct.toFixed(1)}%</div>
            <div className="s">lowest value {usd(t.lowestHedged)}</div>
          </div>
          <div className="stat">
            <div className="k">Entry → last price</div>
            <div className="v num">{usd(run.entryPrice)}</div>
            <div className="s">→ {usd(run.endPrice)}</div>
          </div>
          <div className="stat">
            <div className="k">Units held</div>
            <div className="v num">{run.units.toFixed(4)}</div>
            <div className="s">{market.id}, virtual</div>
          </div>
        </div>
        <p className="note mt-4" data-testid="sim-note">
          Simulation on past {market.description} prices with premiums modelled by Black-Scholes from the inputs in each step. It is
          not a quote, not a recorded trade and not a future result. The hedged value includes any open put at its model value.
        </p>
      </div>

      <div className="panel">
        <div className="panel-title">
          <h3 className="h3">Value per daily check</h3>
          <div className="legend">
            <span>
              <i style={{ background: "repeating-linear-gradient(90deg,#8a86ae 0 5px,transparent 5px 10px)" }} />
              Held alone
            </span>
            <span>
              <i style={{ background: "linear-gradient(90deg,#7b4dff,#2aa9c8)" }} />
              With the puts
            </span>
            <span>
              <i style={{ background: "rgba(123,77,255,0.35)", height: 8 }} />
              Put open
            </span>
          </div>
        </div>
        <RunChart series={run.series} steps={run.steps} />
        <p className="fine mt-3">
          One check a day at 21:00 UTC{market.kind === "stock" ? ", weekdays only (the stock feed pauses at weekends)" : ""}. Price at a check = the
          Chainlink round that was current at that moment.
        </p>
      </div>

      <div className="panel">
        <div className="panel-title">
          <h3 className="h3">Decision log</h3>
          <span className="fine">{run.steps.length} entries · rule-based, no model decides</span>
        </div>
        <ol className="tl" data-testid="decision-log">
          {run.steps.map((s, i) => (
            <li key={i} style={{ "--i": i } as React.CSSProperties} data-kind={s.kind}>
              <span className={`node ${s.kind}`}>{s.rule}</span>
              <div className="entry">
                <div className="meta">
                  <span className="rulechip">
                    <b>{s.rule}</b> {RULES[s.rule].name}
                  </span>
                  <span>{day(s.t)}</span>
                  <span>
                    round {s.roundId} · {usd(s.price)}
                  </span>
                </div>
                <p className="did m-0">{s.did}</p>
                <dl className="kv m-0">
                  {s.inputs.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>Held alone / with puts</dt>
                    <dd>
                      {usd(s.hold)} / {usd(s.hedged)}
                    </dd>
                  </div>
                </dl>
                <p className="fine m-0 mt-2">{RULES[s.rule].text}</p>
              </div>
            </li>
          ))}
        </ol>
        {entry ? (
          <p className="fine mt-4" data-testid="reproduce">
            <b>Reproduce:</b> {entry.rule} used Chainlink round {entry.roundId} (proxy round id{" "}
            <span className="num">{proxyRoundId(market.phase, entry.roundId)}</span>) on the {market.description} feed{" "}
            <a className="link" href={explorerAddress(market.feed)} target="_blank" rel="noreferrer">
              {market.feed}
            </a>{" "}
            = {usd(entry.price)}, updated {day(entry.roundAt)}. Check it with eth_call getRoundData(
            {proxyRoundId(market.phase, entry.roundId)}) on that address.
          </p>
        ) : null}
      </div>

      <div className="panel" data-testid="run-source">
        <h3 className="h3">Where the prices come from</h3>
        <dl className="kv">
          <div>
            <dt>Feed</dt>
            <dd>
              <a className="link" href={explorerAddress(market.feed)} target="_blank" rel="noreferrer">
                {market.description}
              </a>
            </dd>
          </div>
          <div>
            <dt>Feed address</dt>
            <dd>{market.feed}</dd>
          </div>
          <div>
            <dt>Rounds used</dt>
            <dd>{source.rounds.toLocaleString("en-US")} (phase {market.phase})</dd>
          </div>
          <div>
            <dt>Latest round on chain</dt>
            <dd>{source.latestRound ?? "not read"}</dd>
          </div>
          <div>
            <dt>Read at</dt>
            <dd>{new Date(source.readAt).toISOString().slice(0, 19).replace("T", " ")} UTC</dd>
          </div>
          <div>
            <dt>History complete</dt>
            <dd>{source.complete ? "yes" : `no${source.problem ? ` (${source.problem})` : ""}`}</dd>
          </div>
        </dl>
        <p className="fine mt-3">
          Every round can be re-read by anyone with getRoundData(roundId) on the feed. Older rounds come from a bundled snapshot taken
          at block {source.snapshotBlock.toLocaleString("en-US")}; newer ones are read live.
        </p>
      </div>
    </div>
  );
}
