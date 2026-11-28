import { checkpoints, DAY, realizedVol, type Checkpoint, type Round } from "./bars";
import { putPrice } from "./bs";

/*
 * The Protective Put agent, rule by rule. Deterministic code: the same rounds and the same settings always produce the same log.
 * Nothing here is a language model, and nothing here trades: units, premiums and payouts are paper numbers. Premiums are
 * modelled with Black-Scholes (bs.ts) from inputs shown on every step. A simulation over past prices is not a future result.
 */

export type VolMode = "realized" | "manual";

export type RunConfig = {
  market: string;
  /** First day of the run (unix seconds, any time that day). */
  start: number;
  /** Length of the run in days. */
  days: number;
  /** Days to expiry of each put. */
  tenorDays: number;
  /** How far below the price the strike sits, percent (7 = strike at 93% of the price). */
  otmPct: number;
  /** Virtual capital in USD. */
  capital: number;
  volMode: VolMode;
  /** Annual volatility in percent when volMode is "manual". */
  volPct: number;
  /** Daily returns used for realised volatility. */
  volLookback: number;
  /** Annual rate in percent. */
  ratePct: number;
  /** Calm gate: buy a put only while realised volatility is at or below gateMaxVol. */
  gateOn: boolean;
  gateMaxVol: number;
  /** Premium budget breaker: total premiums may not exceed this percent of capital. */
  budgetPct: number;
  /** Buy a new put after each expiry while the run continues. */
  roll: boolean;
};

export type RuleId = "R1" | "R2" | "R3" | "R4" | "R5" | "R6" | "R7" | "R8";

export const RULES: Record<RuleId, { name: string; text: string }> = {
  R1: { name: "Entry", text: "On the first check, put the whole virtual capital into the underlying at the feed price." },
  R2: { name: "Calm gate", text: "Buy a put only while realised volatility is at or below the gate. Otherwise wait and check again the next day." },
  R3: { name: "Strike", text: "Strike = price at the check x (1 - distance below price)." },
  R4: { name: "Premium model", text: "Premium = Black-Scholes European put with the volatility, rate and days shown. Modelled, not quoted." },
  R5: { name: "Budget breaker", text: "Do not buy a put that would take total premiums above the budget (percent of capital)." },
  R6: { name: "Expiry", text: "At expiry the put pays strike minus price when the price is below the strike, else nothing." },
  R7: { name: "Roll", text: "After an expiry, look for a new put on the same rules if at least 7 days of the run remain; the last put is shortened to fit." },
  R8: { name: "End of run", text: "At the last check, an open put is valued with the same model (marked, not settled)." },
};

export type StepKind = "entry" | "hedge" | "wait" | "blocked" | "expiry" | "noroll" | "end";

export type Step = {
  kind: StepKind;
  rule: RuleId;
  t: number;
  roundId: number;
  roundAt: number;
  price: number;
  /** Short sentence: what the agent did. */
  did: string;
  inputs: [string, string][];
  /** Premium paid at this step (USD). */
  cost: number;
  /** Put payout at this step (USD). */
  payout: number;
  hold: number;
  hedged: number;
};

export type Point = { t: number; price: number; hold: number; hedged: number; putMark: number; hedgedOn: boolean };

export type RunResult = {
  config: RunConfig;
  ok: true;
  units: number;
  entryPrice: number;
  endPrice: number;
  steps: Step[];
  series: Point[];
  totals: {
    hold: number;
    hedged: number;
    holdPct: number;
    hedgedPct: number;
    premiums: number;
    payouts: number;
    puts: number;
    daysHedged: number;
    daysChecked: number;
    holdMaxDrawdownPct: number;
    hedgedMaxDrawdownPct: number;
    lowestHold: number;
    lowestHedged: number;
  };
};

export type RunError = { ok: false; error: string };

const MIN_ROLL_DAYS = 7;
const fmt = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (n: number) => `$${fmt(n)}`;
const pct = (n: number, d = 1) => `${fmt(n, d)}%`;

export function periodsPerYear(weekdaysOnly: boolean) {
  return weekdaysOnly ? 252 : 365;
}

export function validate(c: RunConfig): string | null {
  if (!(c.days >= 7 && c.days <= 180)) return "Run length must be 7 to 180 days.";
  if (!(c.tenorDays >= 3 && c.tenorDays <= 90)) return "Put tenor must be 3 to 90 days.";
  if (!(c.otmPct >= 0 && c.otmPct <= 40)) return "Strike distance must be 0% to 40% below the price.";
  if (!(c.capital >= 100 && c.capital <= 10_000_000)) return "Virtual capital must be $100 to $10,000,000.";
  if (c.volMode === "manual" && !(c.volPct >= 1 && c.volPct <= 300)) return "Manual volatility must be 1% to 300%.";
  if (!(c.volLookback >= 5 && c.volLookback <= 60)) return "Volatility lookback must be 5 to 60 daily returns.";
  if (!(c.ratePct >= 0 && c.ratePct <= 20)) return "Rate must be 0% to 20%.";
  if (!(c.gateMaxVol >= 5 && c.gateMaxVol <= 300)) return "Gate must be 5% to 300%.";
  if (!(c.budgetPct >= 0.1 && c.budgetPct <= 50)) return "Premium budget must be 0.1% to 50% of capital.";
  return null;
}

function maxDrawdown(values: number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    if (peak > 0) worst = Math.max(worst, (peak - v) / peak);
  }
  return worst * 100;
}

/**
 * Runs the agent over Chainlink rounds. `rounds` must be sorted by time. `now` bounds the run (no checkpoint in the future).
 */
export function runProtectivePut(rounds: Round[], c: RunConfig, weekdaysOnly: boolean, now: number): RunResult | RunError {
  const bad = validate(c);
  if (bad) return { ok: false, error: bad };
  const end = Math.min(c.start + c.days * DAY, now);
  // Extra history before the start so realised volatility exists on day one.
  const lookbackSpan = Math.ceil(c.volLookback * (weekdaysOnly ? 1.5 : 1.1) + 4) * DAY;
  const all = checkpoints(rounds, c.start - lookbackSpan, end, weekdaysOnly);
  const first = all.findIndex((p) => p.t >= c.start);
  if (first < 0 || all.length - first < 3) return { ok: false, error: "Not enough feed history in this window. Pick a later start or a shorter run." };
  const ppy = periodsPerYear(weekdaysOnly);
  const days = all.slice(first);

  const p0 = days[0].round.answer;
  const units = c.capital / p0;
  let cash = 0; // premiums paid (negative) and payouts received (positive)
  let premiums = 0;
  let payouts = 0;
  let puts = 0;
  let daysHedged = 0;
  let put: { strike: number; expiry: number; sigma: number; boughtAt: number } | null = null;
  let breakerTripped = false;
  let rollAllowed = true; // first put is always looked for; later ones need c.roll
  const steps: Step[] = [];
  const series: Point[] = [];

  const volAt = (globalIndex: number): number | null => {
    if (c.volMode === "manual") return c.volPct;
    return realizedVol(all, globalIndex, c.volLookback, ppy);
  };
  const mark = (p: Checkpoint) => (put ? putPrice({ s: p.round.answer, k: put.strike, t: Math.max(0, put.expiry - p.t) / (365 * DAY), r: c.ratePct / 100, sigma: put.sigma / 100 }) * units : 0);
  const values = (p: Checkpoint) => {
    const hold = units * p.round.answer;
    return { hold, hedged: hold + cash + mark(p) };
  };
  const base = (p: Checkpoint, kind: StepKind, rule: RuleId, did: string, inputs: [string, string][], cost = 0, payout = 0): Step => {
    const v = values(p);
    return { kind, rule, t: p.t, roundId: p.round.id, roundAt: p.round.updatedAt, price: p.round.answer, did, inputs, cost, payout, hold: v.hold, hedged: v.hedged };
  };

  steps.push(
    base(days[0], "entry", "R1", `Put ${usd(c.capital)} of virtual capital into ${c.market} at ${usd(p0)}.`, [
      ["Price", usd(p0)],
      ["Units", fmt(units, 6)],
      ["Capital", usd(c.capital)],
    ]),
  );

  let waitedSince: number | null = null;
  let waitCount = 0;
  const flushWait = (p: Checkpoint, why: string) => {
    if (waitCount > 1) steps.push(base(p, "wait", "R2", `Still waiting: the gate stayed closed for ${waitCount} checks in a row.`, [["Last reason", why]]));
    waitedSince = null;
    waitCount = 0;
  };

  for (let i = 0; i < days.length; i++) {
    const p = days[i];
    const gi = first + i;
    const price = p.round.answer;

    // R6: expiry of the open put (settled at the first check at or after expiry).
    if (put && p.t >= put.expiry) {
      const pay = Math.max(put.strike - price, 0) * units;
      cash += pay;
      payouts += pay;
      const k = put.strike;
      put = null;
      steps.push(
        base(p, "expiry", "R6", pay > 0 ? `Put expired in the money and paid ${usd(pay)}.` : `Put expired worthless: price ${usd(price)} is above the strike ${usd(k)}.`, [
          ["Price at check", usd(price)],
          ["Strike", usd(k)],
          ["Payout", usd(pay)],
        ], 0, pay),
      );
      rollAllowed = c.roll;
      if (!c.roll) steps.push(base(p, "noroll", "R7", "Roll is off: the holding continues without a put.", [["Roll", "off"]]));
    }

    // Looking for a put: R7 (time left), R2 (gate), R3/R4 (strike, premium), R5 (budget).
    const isLast = i === days.length - 1;
    if (!put && rollAllowed && !breakerTripped && !isLast) {
      const left = Math.floor((end - p.t) / DAY);
      if (puts > 0 && left < MIN_ROLL_DAYS) {
        steps.push(base(p, "noroll", "R7", `No new put: only ${left} days of the run remain (the rule needs ${MIN_ROLL_DAYS}).`, [["Days left", String(left)]]));
        rollAllowed = false;
      } else {
        const vol = volAt(gi);
        const tenor = Math.max(1, Math.min(c.tenorDays, left));
        if (vol === null) {
          if (waitCount === 0) waitedSince = p.t;
          waitCount++;
          if (waitCount === 1) steps.push(base(p, "wait", "R2", "Waiting: not enough earlier checks to measure volatility yet.", [["Lookback", `${c.volLookback} returns`]]));
        } else if (c.gateOn && vol > c.gateMaxVol) {
          if (waitCount === 0) {
            waitedSince = p.t;
            steps.push(base(p, "wait", "R2", `Gate closed: realised volatility ${pct(vol)} is above the gate ${pct(c.gateMaxVol, 0)}. Checking again tomorrow.`, [
              ["Realised vol", pct(vol)],
              ["Gate", pct(c.gateMaxVol, 0)],
            ]));
          }
          waitCount++;
        } else {
          if (waitCount > 0) flushWait(p, "gate closed");
          const strike = price * (1 - c.otmPct / 100);
          const prem = putPrice({ s: price, k: strike, t: tenor / 365, r: c.ratePct / 100, sigma: vol / 100 }) * units;
          if (premiums + prem > (c.budgetPct / 100) * c.capital) {
            breakerTripped = true;
            steps.push(base(p, "blocked", "R5", `Breaker: this put (${usd(prem)}) would take premiums to ${usd(premiums + prem)}, over the ${pct(c.budgetPct)} budget (${usd((c.budgetPct / 100) * c.capital)}). No more puts in this run.`, [
              ["Premium", usd(prem)],
              ["Paid so far", usd(premiums)],
              ["Budget", usd((c.budgetPct / 100) * c.capital)],
            ]));
          } else {
            cash -= prem;
            premiums += prem;
            puts++;
            put = { strike, expiry: p.t + tenor * DAY, sigma: vol, boughtAt: p.t };
            steps.push(
              base(p, "hedge", puts === 1 ? "R3" : "R7", `${puts === 1 ? "Bought" : "Rolled into"} a ${tenor}-day put at strike ${usd(strike)} for a modelled ${usd(prem)}.`, [
                ["Price", usd(price)],
                ["Strike", `${usd(strike)} (${pct(c.otmPct, 1)} below)`],
                ["Volatility", `${pct(vol)} ${c.volMode === "manual" ? "(set by you)" : `(realised, ${c.volLookback} returns)`}`],
                ["Rate", pct(c.ratePct, 2)],
                ["Days", String(tenor)],
                ["Premium", `${usd(prem)} (${pct((prem / (price * units)) * 100, 2)} of the holding)`],
                ["Floor", usd((strike - prem / units) * units)],
              ], prem),
            );
          }
        }
      }
    }
    if (put) daysHedged++;
    const v = values(p);
    series.push({ t: p.t, price, hold: v.hold, hedged: v.hedged, putMark: mark(p), hedgedOn: Boolean(put) });
  }

  const last = days[days.length - 1];
  if (waitCount > 0) flushWait(last, "gate closed");
  void waitedSince;
  const v = values(last);
  steps.push(
    base(last, "end", "R8", put ? `Run ends with a put still open, valued at ${usd(mark(last))} by the model (not settled).` : "Run ends with no open put.", [
      ["Last price", usd(last.round.answer)],
      ["Held alone", usd(v.hold)],
      ["With the puts", usd(v.hedged)],
    ]),
  );

  return {
    config: c,
    ok: true,
    units,
    entryPrice: p0,
    endPrice: last.round.answer,
    steps,
    series,
    totals: {
      hold: v.hold,
      hedged: v.hedged,
      holdPct: (v.hold / c.capital - 1) * 100,
      hedgedPct: (v.hedged / c.capital - 1) * 100,
      premiums,
      payouts,
      puts,
      daysHedged,
      daysChecked: days.length,
      holdMaxDrawdownPct: maxDrawdown(series.map((s) => s.hold)),
      hedgedMaxDrawdownPct: maxDrawdown(series.map((s) => s.hedged)),
      lowestHold: Math.min(...series.map((s) => s.hold)),
      lowestHedged: Math.min(...series.map((s) => s.hedged)),
    },
  };
}

/** The default run a visitor sees first: ETH, the last 90 days, 7% below, 30-day puts. */
export function presetConfig(now: number, market = "ETH"): RunConfig {
  const start = Math.floor((now - 90 * DAY) / DAY) * DAY;
  return {
    market,
    start,
    days: 90,
    tenorDays: 30,
    otmPct: 7,
    capital: 10_000,
    volMode: "realized",
    volPct: 60,
    volLookback: 20,
    ratePct: 4,
    gateOn: true,
    gateMaxVol: market === "ETH" ? 90 : 70,
    budgetPct: 8,
    roll: true,
  };
}

/** Canonical text of a config (sorted keys) for hashing and URLs. */
export function canonical(c: RunConfig): string {
  const keys = Object.keys(c).sort() as (keyof RunConfig)[];
  return JSON.stringify(keys.map((k) => [k, c[k]]));
}
