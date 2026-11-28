import { allowPublic, tooMany } from "@/lib/guard";
import { configFromParams } from "@/lib/engine/params";
import { bad, fail, ok } from "@/lib/server/respond";
import { runFor } from "@/lib/server/runs";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/run?market=ETH&days=90&tenor=30&otm=7&capital=10000&vol=realized&lookback=20&rate=4&gate=90&budget=8&roll=1
 * Runs the rule-based Protective Put agent on the Chainlink history and returns the decision log, the daily series and the
 * totals next to holding alone. Every parameter is optional (defaults = the preset). Simulated, not a future result.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "run", 20, 600))) return tooMany();
  const parsed = configFromParams(new URL(request.url).searchParams, Math.floor(Date.now() / 1000));
  if ("error" in parsed) return bad(parsed.error);
  try {
    const r = await runFor(parsed.config);
    if (!r.result.ok) return bad(r.result.error);
    return ok({ ...r, note: "Simulation on past Chainlink prices with modelled premiums. Not a future result, not a quote, not advice." }, 30);
  } catch (e) {
    return fail(e);
  }
}
