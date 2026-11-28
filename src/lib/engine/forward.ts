import { checkpoints, DAY, realizedVol, type Round } from "./bars";
import { premiumBps } from "./bs";
import { periodsPerYear, type RunConfig } from "./run";

/*
 * Inputs for a forward test committed now: the latest feed price, realised volatility up to now (same lookback and daily checks
 * as the run), and the modelled premium in basis points of the entry price. The paper book reads its own entry price at the
 * commit block; the premium is stored as basis points so a price move between this page and that block does not change it.
 */
export type ForwardPlan = {
  price: number;
  priceAt: number;
  volPct: number | null;
  strikeBps: number;
  tenorDays: number;
  rateBps: number;
  sigmaBps: number | null;
  premiumBps: number | null;
  capitalUnits: string; // 8 decimals, as the book wants
};

export function forwardPlan(rounds: Round[], c: RunConfig, weekdaysOnly: boolean, now: number): ForwardPlan | null {
  if (!rounds.length) return null;
  const last = rounds[rounds.length - 1];
  const span = Math.ceil(c.volLookback * (weekdaysOnly ? 1.5 : 1.1) + 6) * DAY;
  const pts = checkpoints(rounds, now - span, now, weekdaysOnly);
  // The latest price becomes the last point, so volatility includes today's move.
  pts.push({ t: now, round: last, age: now - last.updatedAt });
  const vol = c.volMode === "manual" ? c.volPct : realizedVol(pts, pts.length - 1, Math.min(c.volLookback, pts.length - 1), periodsPerYear(weekdaysOnly));
  const strikeBps = Math.round((100 - c.otmPct) * 100);
  const sigmaBps = vol === null ? null : Math.max(1, Math.round(vol * 100));
  const rateBps = Math.round(c.ratePct * 100);
  return {
    price: last.answer,
    priceAt: last.updatedAt,
    volPct: vol,
    strikeBps,
    tenorDays: c.tenorDays,
    rateBps,
    sigmaBps,
    // Computed from the rounded basis points that go on chain, so anyone can recompute it from the stored run.
    premiumBps: sigmaBps === null ? null : premiumBps(strikeBps, c.tenorDays, rateBps / 100, sigmaBps / 100),
    capitalUnits: BigInt(Math.round(c.capital * 1e8)).toString(),
  };
}

/** Model check for a stored run: the premium the stored inputs give, against what was committed. */
export function modelCheck(r: { strikeBps: number; premiumBps: number; sigmaBps: number; rateBps: number; tenorDays: number }) {
  const expected = premiumBps(r.strikeBps, r.tenorDays, r.rateBps / 100, r.sigmaBps / 100);
  return { expected, matches: expected === r.premiumBps };
}
