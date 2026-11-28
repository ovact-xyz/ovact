import { MARKETS } from "@/config/markets.generated";
import { DAY } from "./bars";
import { presetConfig, validate, type RunConfig } from "./run";

/*
 * Run settings <-> URL query, shared by the /run page, the share links and GET /api/run. Unknown or missing values fall back to
 * the preset; out-of-range values are refused with the reason.
 */

const num = (v: string | null) => (v === null || v.trim() === "" ? null : Number(v));

export function configFromParams(q: URLSearchParams, now: number): { config: RunConfig } | { error: string } {
  const market = (q.get("market") ?? "ETH").toUpperCase();
  if (!MARKETS.some((m) => m.id === market)) return { error: `Unknown market ${market.slice(0, 8)}. Use ${MARKETS.map((m) => m.id).join(", ")}.` };
  const base = presetConfig(now, market);
  const c: RunConfig = { ...base };
  const days = num(q.get("days"));
  if (days !== null) c.days = Math.round(days);
  const start = q.get("start");
  if (start) {
    const t = Date.parse(`${start}T00:00:00Z`);
    if (!Number.isFinite(t)) return { error: "start must be a date like 2026-09-01." };
    c.start = Math.floor(t / 1000);
  } else {
    c.start = Math.floor((now - c.days * DAY) / DAY) * DAY;
  }
  const map: [keyof RunConfig, string][] = [
    ["tenorDays", "tenor"],
    ["otmPct", "otm"],
    ["capital", "capital"],
    ["volPct", "volpct"],
    ["volLookback", "lookback"],
    ["ratePct", "rate"],
    ["gateMaxVol", "gate"],
    ["budgetPct", "budget"],
  ];
  for (const [k, p] of map) {
    const v = num(q.get(p));
    if (v !== null) {
      if (!Number.isFinite(v)) return { error: `${p} must be a number.` };
      (c[k] as number) = v;
    }
  }
  const vol = q.get("vol");
  if (vol) c.volMode = vol === "manual" ? "manual" : "realized";
  const gateOff = q.get("gateoff");
  if (gateOff !== null) c.gateOn = gateOff !== "1";
  const roll = q.get("roll");
  if (roll !== null) c.roll = roll !== "0";
  if (c.start > now - 7 * DAY) return { error: "The run must start at least 7 days ago." };
  const bad = validate(c);
  return bad ? { error: bad } : { config: c };
}

export function paramsFromConfig(c: RunConfig): string {
  const q = new URLSearchParams();
  q.set("market", c.market);
  q.set("start", new Date(c.start * 1000).toISOString().slice(0, 10));
  q.set("days", String(c.days));
  q.set("tenor", String(c.tenorDays));
  q.set("otm", String(c.otmPct));
  q.set("capital", String(c.capital));
  q.set("vol", c.volMode);
  if (c.volMode === "manual") q.set("volpct", String(c.volPct));
  q.set("lookback", String(c.volLookback));
  q.set("rate", String(c.ratePct));
  q.set("gate", String(c.gateMaxVol));
  if (!c.gateOn) q.set("gateoff", "1");
  q.set("budget", String(c.budgetPct));
  q.set("roll", c.roll ? "1" : "0");
  return q.toString();
}
