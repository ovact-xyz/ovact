/*
 * Daily checkpoints from Chainlink rounds. The price "at" time T is the answer of the LATEST round with updatedAt <= T: what the
 * feed was publishing at that moment. The paper book proves the same thing on chain with two getRoundData reads (round, round + 1).
 */

export type Round = { id: number; answer: number; updatedAt: number };

/** Compact wire row: [aggregator round, answer as an 8-decimal integer string, updatedAt]. */
export type RoundRow = [number, string, number];

export const rowsToRounds = (rows: RoundRow[]): Round[] => rows.map(([id, a, t]) => ({ id, answer: Number(a) / 1e8, updatedAt: t }));

/** Index of the latest round with updatedAt <= t in rounds sorted by time, or -1. */
export function roundIndexAt(rounds: Round[], t: number): number {
  let lo = 0;
  let hi = rounds.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rounds[mid].updatedAt <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export const DAY = 86_400;
/** Daily checkpoint time: 21:00 UTC, after the US cash session closes (stock feeds follow US market hours). */
export const CHECK_HOUR_UTC = 21;

export const checkpointOf = (dayStart: number) => dayStart + CHECK_HOUR_UTC * 3600;
export const dayStartOf = (t: number) => Math.floor(t / DAY) * DAY;
export const isWeekend = (t: number) => {
  const d = new Date(t * 1000).getUTCDay();
  return d === 0 || d === 6;
};

export type Checkpoint = { t: number; round: Round; age: number };

/**
 * Checkpoints (21:00 UTC each day) with from <= t <= to. Stock markets skip Saturdays and Sundays (their feeds pause).
 * Days before the first round are left out.
 */
export function checkpoints(rounds: Round[], from: number, to: number, weekdaysOnly: boolean): Checkpoint[] {
  const out: Checkpoint[] = [];
  for (let d = dayStartOf(from); d <= dayStartOf(to); d += DAY) {
    const t = checkpointOf(d);
    if (t > to) break;
    if (t < from) continue;
    if (weekdaysOnly && isWeekend(t)) continue;
    const k = roundIndexAt(rounds, t);
    if (k < 0) continue;
    out.push({ t, round: rounds[k], age: t - rounds[k].updatedAt });
  }
  return out;
}

/** Annualised volatility (%) of daily log returns over the checkpoints that end at index `end` (inclusive), `lookback` returns. */
export function realizedVol(points: Checkpoint[], end: number, lookback: number, periodsPerYear: number): number | null {
  const start = end - lookback;
  if (start < 0) return null;
  const rets: number[] = [];
  for (let i = start + 1; i <= end; i++) rets.push(Math.log(points[i].round.answer / points[i - 1].round.answer));
  if (rets.length < 2) return null;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(variance * periodsPerYear) * 100;
}
