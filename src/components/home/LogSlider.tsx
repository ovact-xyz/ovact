"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "@/components/site/Icons";

export type SlideStep = { rule: string; name: string; did: string; when: string; round: number; price: string };

/*
 * The reference's testimonial slider, carrying real entries instead of quotes: each slide is one step of the preset run,
 * computed on the server from Chainlink rounds. Cross-fades every 5 s with segmented progress dashes; pauses on hover/focus.
 */
export function LogSlider({ steps, caption }: { steps: SlideStep[]; caption: string }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || steps.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setI((k) => (k + 1) % steps.length), 5000);
    return () => clearTimeout(t);
  }, [i, paused, steps.length]);
  if (!steps.length) return null;
  return (
    <div className="quote-box" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} data-testid="log-slider">
      {steps.map((s, k) => (
        <div key={k} className={`slide ${k === i ? "on" : ""}`} aria-hidden={k !== i}>
          <p className="said m-0">“{s.did}”</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <span className="rulechip">
              <b>{s.rule}</b> {s.name}
            </span>
            <span className="fine num">
              {s.when} · round {s.round} · {s.price}
            </span>
          </div>
        </div>
      ))}
      <div className="mt-8 flex items-center justify-center gap-3">
        <button type="button" className="arrbtn" aria-label="Previous entry" onClick={() => setI((k) => (k - 1 + steps.length) % steps.length)}>
          <span style={{ display: "inline-flex", transform: "rotate(180deg)" }}>
            <ArrowRight size={14} />
          </span>
        </button>
        <button type="button" className="arrbtn" aria-label="Next entry" onClick={() => setI((k) => (k + 1) % steps.length)}>
          <ArrowRight size={14} />
        </button>
      </div>
      <div className={`dashes ${paused ? "paused" : ""}`}>
        {steps.map((_, k) => (
          <button key={k} type="button" aria-label={`Entry ${k + 1}`} aria-current={k === i ? "true" : "false"} onClick={() => setI(k)} />
        ))}
      </div>
      <p className="fine mx-auto mt-6 max-w-[620px]">
        {caption} <Link className="link" href="/run">Open the whole log</Link>
      </p>
    </div>
  );
}
