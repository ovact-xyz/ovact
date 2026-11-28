"use client";

import { useEffect, useState } from "react";

/*
 * The reference's two city clocks, made useful: UTC (every run checks at 21:00 UTC) and New York with the US cash session
 * status, because the stock feeds only move while that market trades (24/5 schedule; holidays are not modelled here).
 */
function nyParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { hm: `${p.hour === "24" ? "00" : p.hour}:${p.minute}`, wd: p.weekday, h: Number(p.hour) % 24, m: Number(p.minute) };
}

export function Clocks() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  const utc = now ? now.toISOString().slice(11, 19) : "--:--:--";
  const ny = now ? nyParts(now) : null;
  const mins = ny ? ny.h * 60 + ny.m : 0;
  const open = ny ? !["Sat", "Sun"].includes(ny.wd) && mins >= 570 && mins < 960 : false;
  return (
    <div className="clocks" data-testid="clocks">
      <span>
        UTC<b>{utc}</b>
      </span>
      <span>
        New York<b>{ny ? ny.hm : "--:--"}</b>
      </span>
      <span>
        US cash session<b>{ny ? (open ? "open" : "closed") : "—"}</b>
      </span>
    </div>
  );
}
