import assert from "node:assert/strict";
import { test } from "node:test";
import ETH from "../../data/rounds/ETH.json";
import { checkpoints, DAY, realizedVol, roundIndexAt, rowsToRounds, type RoundRow } from "./bars";
import { normCdf, premiumBps, putDelta, putPrice } from "./bs";
import { canonical, presetConfig, runProtectivePut, validate, type RunConfig } from "./run";

const rounds = rowsToRounds((ETH as unknown as { rounds: RoundRow[] }).rounds);
const NOW = rounds[rounds.length - 1].updatedAt + 3600;

test("normal CDF matches tables", () => {
  assert.ok(Math.abs(normCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normCdf(1.96) - 0.9750021) < 1e-6);
  assert.ok(Math.abs(normCdf(-1) - 0.1586553) < 1e-6);
});

test("Black-Scholes put matches the textbook value", () => {
  // S=100, K=100, T=1, r=5%, sigma=20% -> put 5.5735
  const p = putPrice({ s: 100, k: 100, t: 1, r: 0.05, sigma: 0.2 });
  assert.ok(Math.abs(p - 5.5735) < 1e-3, String(p));
  // Put-call parity: C - P = S - K e^{-rT}; C = 10.4506
  assert.ok(Math.abs(10.4506 - p - (100 - 100 * Math.exp(-0.05))) < 1e-3);
  assert.equal(putPrice({ s: 90, k: 100, t: 0, r: 0.05, sigma: 0.2 }), 10);
  const d = putDelta({ s: 100, k: 100, t: 1, r: 0.05, sigma: 0.2 });
  assert.ok(d < 0 && d > -1);
});

test("premium bps rounds up and grows with volatility and time", () => {
  const a = premiumBps(9300, 30, 4, 50);
  const b = premiumBps(9300, 30, 4, 80);
  const c = premiumBps(9300, 60, 4, 50);
  assert.ok(a >= 1 && b > a && c > a);
  const exact = putPrice({ s: 1, k: 0.93, t: 30 / 365, r: 0.04, sigma: 0.5 }) * 10_000;
  assert.equal(a, Math.ceil(exact));
});

test("round lookup picks the round current at a time", () => {
  const r = [
    { id: 1, answer: 1, updatedAt: 100 },
    { id: 2, answer: 2, updatedAt: 200 },
  ];
  assert.equal(roundIndexAt(r, 99), -1);
  assert.equal(roundIndexAt(r, 150), 0);
  assert.equal(roundIndexAt(r, 200), 1);
});

test("real ETH rounds: checkpoints and realised volatility", () => {
  assert.ok(rounds.length > 3000);
  for (let i = 1; i < rounds.length; i++) assert.ok(rounds[i].updatedAt >= rounds[i - 1].updatedAt);
  const pts = checkpoints(rounds, NOW - 60 * DAY, NOW, false);
  assert.ok(pts.length >= 58 && pts.length <= 61);
  for (const p of pts) assert.ok(p.round.updatedAt <= p.t);
  const v = realizedVol(pts, pts.length - 1, 20, 365);
  assert.ok(v !== null && v > 5 && v < 300, String(v));
});

test("preset run on real ETH rounds is deterministic and logs every rule", () => {
  const cfg = presetConfig(NOW);
  const a = runProtectivePut(rounds, cfg, false, NOW);
  const b = runProtectivePut(rounds, cfg, false, NOW);
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  assert.deepEqual(a, b);
  assert.equal(a.steps[0].kind, "entry");
  assert.equal(a.steps.at(-1)?.kind, "end");
  // hedged = hold - premiums + payouts + open put mark
  const last = a.series.at(-1)!;
  assert.ok(Math.abs(last.hedged - (last.hold - a.totals.premiums + a.totals.payouts + last.putMark)) < 1e-6);
  assert.ok(a.totals.premiums <= (cfg.budgetPct / 100) * cfg.capital + 1e-9);
  for (const s of a.steps) assert.ok(s.roundAt <= s.t);
});

test("breaker stops buying when the budget is tiny", () => {
  const cfg: RunConfig = { ...presetConfig(NOW), budgetPct: 0.1, gateOn: false };
  const r = runProtectivePut(rounds, cfg, false, NOW);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.totals.puts, 0);
  assert.ok(r.steps.some((s) => s.kind === "blocked" && s.rule === "R5"));
  assert.ok(Math.abs(r.totals.hedged - r.totals.hold) < 1e-9);
});

test("closed gate means no put and a logged reason", () => {
  const cfg: RunConfig = { ...presetConfig(NOW), gateMaxVol: 5 };
  const r = runProtectivePut(rounds, cfg, false, NOW);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.totals.puts, 0);
  assert.ok(r.steps.some((s) => s.kind === "wait" && s.rule === "R2"));
});

test("manual volatility and no roll", () => {
  const cfg: RunConfig = { ...presetConfig(NOW), volMode: "manual", volPct: 70, gateOn: false, roll: false };
  const r = runProtectivePut(rounds, cfg, false, NOW);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.totals.puts, 1);
  assert.ok(r.steps.some((s) => s.kind === "noroll"));
});

test("validation and canonical form", () => {
  assert.match(validate({ ...presetConfig(NOW), days: 2 }) ?? "", /Run length/);
  assert.equal(validate(presetConfig(NOW)), null);
  const c = presetConfig(NOW);
  assert.equal(canonical(c), canonical({ ...c }));
  const early = runProtectivePut(rounds, { ...c, start: rounds[0].updatedAt - 400 * DAY }, false, rounds[0].updatedAt - 300 * DAY);
  assert.equal(early.ok, false);
});

test("forward plan: premium from the rounded on-chain inputs, and the model check agrees", async () => {
  const { forwardPlan, modelCheck } = await import("./forward");
  const cfg = presetConfig(NOW);
  const f = forwardPlan(rounds, cfg, false, NOW);
  assert.ok(f && f.premiumBps !== null && f.sigmaBps !== null);
  if (!f || f.premiumBps === null || f.sigmaBps === null) return;
  assert.equal(f.strikeBps, 9300);
  assert.equal(f.capitalUnits, "1000000000000");
  assert.ok(modelCheck({ strikeBps: f.strikeBps, premiumBps: f.premiumBps, sigmaBps: f.sigmaBps, rateBps: f.rateBps, tenorDays: f.tenorDays }).matches);
  assert.equal(modelCheck({ strikeBps: 9300, premiumBps: f.premiumBps + 5, sigmaBps: f.sigmaBps, rateBps: 400, tenorDays: 30 }).matches, false);
});
