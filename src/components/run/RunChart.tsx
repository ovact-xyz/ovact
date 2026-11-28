import type { Point, Step } from "@/lib/engine/run";

/*
 * Held alone (dashed) against held with the puts (gradient), per daily check, with the days a put was open shaded and markers
 * where a put was bought (violet) or expired (teal). Pure SVG, server-rendered; the hedged line draws in under motion.
 */
const W = 900;
const H = 300;
const PAD = { l: 64, r: 14, t: 14, b: 28 };

const money = (n: number) => (Math.abs(n) >= 1000 ? `$${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : `$${n.toFixed(0)}`);

export function RunChart({ series, steps }: { series: Point[]; steps: Step[] }) {
  if (series.length < 2) return null;
  const vals = series.flatMap((p) => [p.hold, p.hedged]);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const pad = (hi - lo) * 0.08 || hi * 0.05;
  lo -= pad;
  hi += pad;
  const t0 = series[0].t;
  const t1 = series[series.length - 1].t;
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const path = (k: "hold" | "hedged") => series.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p[k]).toFixed(1)}`).join(" ");
  const bands: [number, number][] = [];
  let open: number | null = null;
  series.forEach((p, i) => {
    if (p.hedgedOn && open === null) open = i;
    if ((!p.hedgedOn || i === series.length - 1) && open !== null) {
      bands.push([series[open].t, p.t]);
      open = null;
    }
  });
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => lo + (hi - lo) * k);
  const dates = [0, 0.5, 1].map((k) => t0 + (t1 - t0) * k);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Value of the holding alone and with the puts, per daily check" data-testid="run-chart">
      <defs>
        <linearGradient id="hedgegrad" x1="0" x2="1">
          <stop offset="0" stopColor="#7b4dff" />
          <stop offset="0.55" stopColor="#4b57f5" />
          <stop offset="1" stopColor="#2aa9c8" />
        </linearGradient>
      </defs>
      {bands.map(([a, b], i) => (
        <rect key={i} x={x(a)} y={PAD.t} width={Math.max(1, x(b) - x(a))} height={H - PAD.t - PAD.b} fill="rgba(123,77,255,0.08)" />
      ))}
      {ticks.map((v, i) => (
        <g key={i}>
          <line className="axis" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} opacity={i === 0 ? 1 : 0.5} />
          <text x={PAD.l - 8} y={y(v) + 3} textAnchor="end">
            {money(v)}
          </text>
        </g>
      ))}
      {dates.map((t, i) => (
        <text key={i} x={x(t)} y={H - 8} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>
          {new Date(t * 1000).toISOString().slice(0, 10)}
        </text>
      ))}
      <path className="ln hold" d={path("hold")} />
      <path className="ln hedged" d={path("hedged")} />
      {steps
        .filter((s) => s.kind === "hedge" || s.kind === "expiry")
        .map((s, i) => (
          <circle key={i} cx={x(Math.min(Math.max(s.t, t0), t1))} cy={y(s.hedged)} r={4.5} fill={s.kind === "hedge" ? "#8f7bff" : "#2aa9c8"} stroke="#100f15" strokeWidth={2} />
        ))}
    </svg>
  );
}
