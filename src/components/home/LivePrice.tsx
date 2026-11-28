"use client";

import { useJson } from "@/lib/useJson";
import { CountUp } from "@/components/site/CountUp";

type Latest = { markets: { id: string; description: string; answer?: string; updatedAt?: number; roundId?: string; error?: string }[]; readAt: number };

/* Live Chainlink prices for the hero: read on Robinhood Chain through /api/latest every 30 s while the tab is visible. */
export function LivePrice() {
  const { data, error } = useJson<Latest>("/api/latest", 30_000);
  const rows = (data?.markets ?? []).filter((m) => m.answer);
  return (
    <div className="mt-8 flex flex-wrap justify-center gap-2" data-testid="live-prices">
      {rows.length ? (
        rows.slice(0, 4).map((m) => (
          <span key={m.id} className="livechip" title={`${m.description}, round ${m.roundId}`}>
            <i />
            {m.id}
            <span className="ink num">
              <CountUp value={Number(m.answer) / 1e8} digits={2} prefix="$" />
            </span>
            <span className="faint">{m.updatedAt ? ago(m.updatedAt) : ""}</span>
          </span>
        ))
      ) : (
        <span className={`livechip ${error ? "off" : ""}`}>
          <i />
          {error ? "Chainlink prices unavailable right now" : "Reading Chainlink prices on Robinhood Chain…"}
        </span>
      )}
    </div>
  );
}

function ago(t: number) {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - t));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)}m ago`;
  if (s < 129600) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
