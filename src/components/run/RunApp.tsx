"use client";

import { useRef, useState } from "react";
import { rowsToRounds, DAY, type RoundRow } from "@/lib/engine/bars";
import { forwardPlan, type ForwardPlan } from "@/lib/engine/forward";
import { paramsFromConfig } from "@/lib/engine/params";
import { presetConfig, runProtectivePut, type RunConfig, type RunResult } from "@/lib/engine/run";
import { todayUtc, unixNow } from "@/lib/time";
import { RunView, type MarketInfo, type SourceInfo } from "@/components/run/RunView";
import { ForwardCommit } from "@/components/run/ForwardCommit";
import { Roll } from "@/components/site/Roll";
import { useCopy } from "@/components/site/CaCopy";
import { CheckIcon, CopyIcon, PlayIcon } from "@/components/site/Icons";

/*
 * The one evaluation page. The first result is computed on the server (it is in the HTML, no JavaScript needed); changing a
 * setting re-runs the same engine in the browser on the same Chainlink history (fetched once per market from /api/history).
 */

type History = { market: string; feed: string; phase: number; rounds: RoundRow[]; snapshotBlock: number; latestRound: number | null; readAt: number; complete: boolean; problem?: string };
export type MarketChoice = { id: string; label: string; kind: string; feed: string; description: string; first: number };

const PRESETS: { name: string; set: (now: number) => RunConfig }[] = [
  { name: "ETH · 90 days · 7% below", set: (now) => presetConfig(now, "ETH") },
  { name: "NVDA · 60 days · 5% below", set: (now) => ({ ...presetConfig(now, "NVDA"), days: 60, start: Math.floor((now - 60 * DAY) / DAY) * DAY, otmPct: 5, tenorDays: 21 }) },
  { name: "SPY · 120 days · gate off", set: (now) => ({ ...presetConfig(now, "SPY"), days: 120, start: Math.floor((now - 120 * DAY) / DAY) * DAY, gateOn: false, budgetPct: 6 }) },
];

export function RunApp({
  markets,
  initial,
}: {
  markets: MarketChoice[];
  initial: { config: RunConfig; result: RunResult | { ok: false; error: string }; market: MarketInfo; source: SourceInfo; plan: ForwardPlan | null };
}) {
  const [cfg, setCfg] = useState<RunConfig>(initial.config);
  const [shown, setShown] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initial.result.ok ? null : initial.result.error);
  const cache = useRef(new Map<string, History>());
  const share = useCopy(typeof window === "undefined" ? "" : `${window.location.origin}/run?${paramsFromConfig(shown.config)}`);

  const set = <K extends keyof RunConfig>(k: K, v: RunConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const market = markets.find((m) => m.id === cfg.market) ?? markets[0];

  async function run(next: RunConfig) {
    setBusy(true);
    setError(null);
    try {
      let h = cache.current.get(next.market);
      if (!h) {
        const res = await fetch(`/api/history?market=${next.market}`);
        const body = (await res.json()) as History & { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Could not read the feed history.");
        h = body;
        cache.current.set(next.market, h);
      }
      const m = markets.find((x) => x.id === next.market)!;
      const rounds = rowsToRounds(h.rounds);
      const now = unixNow();
      const result = runProtectivePut(rounds, next, m.kind === "stock", now);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setShown({
        config: next,
        result,
        market: { id: m.id, label: m.label, kind: m.kind, feed: m.feed, description: m.description, phase: h.phase },
        source: { rounds: h.rounds.length, snapshotBlock: h.snapshotBlock, latestRound: h.latestRound, readAt: h.readAt, complete: h.complete, problem: h.problem ?? null },
        plan: forwardPlan(rounds, next, m.kind === "stock", now),
      });
      window.history.replaceState(null, "", `/run?${paramsFromConfig(next)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const today = todayUtc();
  const startText = new Date(cfg.start * 1000).toISOString().slice(0, 10);
  const num = (k: keyof RunConfig) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value) as never);

  return (
    <div className="grid grid-cols-1 gap-6">
      <form
        className="panel"
        noValidate
        data-testid="run-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run(cfg);
        }}
      >
        <div className="panel-title">
          <h2 className="h3">Settings</h2>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className="rq-btn"
                onClick={() => {
                  const c = p.set(unixNow());
                  setCfg(c);
                  void run(c);
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div className="grid-form">
          <label className="field">
            <span>Underlying (Chainlink feed)</span>
            <select value={cfg.market} onChange={(e) => setCfg((c) => ({ ...c, market: e.target.value, gateMaxVol: e.target.value === "ETH" ? 90 : 70 }))} data-testid="f-market">
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} · {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Start date (UTC)</span>
            <input type="date" value={startText} min={new Date(market.first * 1000 + 30 * DAY * 1000).toISOString().slice(0, 10)} max={today} onChange={(e) => e.target.value && set("start", Math.floor(Date.parse(`${e.target.value}T00:00:00Z`) / 1000))} data-testid="f-start" />
          </label>
          <label className="field">
            <span>Run length (days)</span>
            <input type="number" min={7} max={180} value={cfg.days} onChange={num("days")} data-testid="f-days" />
          </label>
          <label className="field">
            <span>Virtual capital (USD)</span>
            <input type="number" min={100} max={10000000} step={100} value={cfg.capital} onChange={num("capital")} data-testid="f-capital" />
          </label>
          <label className="field">
            <span>Strike, % below price</span>
            <input type="number" min={0} max={40} step="any" value={cfg.otmPct} onChange={num("otmPct")} data-testid="f-otm" />
          </label>
          <label className="field">
            <span>Put tenor (days)</span>
            <input type="number" min={3} max={90} value={cfg.tenorDays} onChange={num("tenorDays")} data-testid="f-tenor" />
          </label>
          <label className="field">
            <span>Volatility input</span>
            <select value={cfg.volMode} onChange={(e) => set("volMode", e.target.value as RunConfig["volMode"])} data-testid="f-volmode">
              <option value="realized">Realised from the feed</option>
              <option value="manual">Set by hand</option>
            </select>
          </label>
          {cfg.volMode === "manual" ? (
            <label className="field">
              <span>Volatility, % a year</span>
              <input type="number" min={1} max={300} value={cfg.volPct} onChange={num("volPct")} data-testid="f-volpct" />
            </label>
          ) : (
            <label className="field">
              <span>Lookback (daily returns)</span>
              <input type="number" min={5} max={60} value={cfg.volLookback} onChange={num("volLookback")} data-testid="f-lookback" />
            </label>
          )}
          <label className="field">
            <span>Rate, % a year</span>
            <input type="number" min={0} max={20} step="any" value={cfg.ratePct} onChange={num("ratePct")} data-testid="f-rate" />
          </label>
          <label className="field">
            <span>Calm gate, max vol %</span>
            <input type="number" min={5} max={300} value={cfg.gateMaxVol} disabled={!cfg.gateOn} onChange={num("gateMaxVol")} data-testid="f-gate" />
          </label>
          <label className="field">
            <span>Premium budget, % of capital</span>
            <input type="number" min={0.1} max={50} step="any" value={cfg.budgetPct} onChange={num("budgetPct")} data-testid="f-budget" />
          </label>
          <div className="field">
            <span>Rules on / off</span>
            <label className="check">
              <input type="checkbox" checked={cfg.gateOn} onChange={(e) => set("gateOn", e.target.checked)} data-testid="f-gateon" /> Calm gate
            </label>
            <label className="check">
              <input type="checkbox" checked={cfg.roll} onChange={(e) => set("roll", e.target.checked)} data-testid="f-roll" /> Roll after expiry
            </label>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="submit" className="btn light" disabled={busy} data-testid="run-go">
            <PlayIcon size={13} />
            <Roll text={busy ? "Running…" : "Run the agent"} />
          </button>
          <button type="button" className="btn dark sm" onClick={share.copy} data-testid="share">
            {share.copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />} {share.copied ? "Link copied" : "Copy link to this run"}
          </button>
          <a className="link small" href={`/api/run?${paramsFromConfig(shown.config)}`} target="_blank" rel="noreferrer">
            Same run as JSON
          </a>
        </div>
        {error ? (
          <p role="alert" className="note bad mt-4" data-testid="run-error">
            {error}
          </p>
        ) : null}
      </form>

      {shown.result.ok ? <RunView run={shown.result} market={shown.market} source={shown.source} /> : null}

      <ForwardCommit config={shown.config} plan={shown.plan} market={shown.market} />
    </div>
  );
}
