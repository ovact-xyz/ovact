"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site-wide scroll motion (referensi/recon-ui/MOTION.txt). Loops (glows, dot drift, arc ripples, the travelling spark) are CSS
 * keyframes in globals.css; this adds the layer that needs scroll position:
 *   [data-reveal]  fades up once in view (.in); --delay staggers siblings
 *   .flip          sticky section: --p (0..1) flips "Entry. / Hedge. / Expiry." and picks the matching note
 *   .reveal-text   words light up (--o) as the paragraph crosses the viewport
 *   [data-rise]    the footer wordmark rises into place
 * Everything is visible by default: hidden start states apply only under html.motion, which MOTION_BOOT sets before paint
 * (and removes again if this script never starts). With prefers-reduced-motion nothing moves.
 */

const AUTO = ["main .panel", "main .note", "main .plan"].join(",");

export function Motion() {
  const path = usePathname();

  useEffect(() => {
    (window as unknown as { __ovMotion?: boolean }).__ovMotion = true;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onScroll = () => {
      if (reduced) return;
      const vh = window.innerHeight || 800;
      document.querySelectorAll<HTMLElement>(".flip").forEach((sec) => {
        const r = sec.getBoundingClientRect();
        const span = r.height - vh;
        const p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
        const words = sec.querySelector<HTMLElement>(".flip-words");
        if (words) words.style.setProperty("--p", p.toFixed(4));
        const k = Math.round(p * 2);
        sec.querySelectorAll(".flip-notes p").forEach((n, i) => n.classList.toggle("on", i === k));
      });
      document.querySelectorAll<HTMLElement>(".reveal-text").forEach((el) => {
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.35)));
        const ws = el.querySelectorAll<HTMLElement>(".w");
        ws.forEach((w, i) => w.style.setProperty("--o", i / ws.length < p ? "1" : "0.18"));
      });
      document.querySelectorAll<HTMLElement>("[data-rise]").forEach((el) => {
        const r = el.getBoundingClientRect();
        const seen = Math.min(1, Math.max(0, (vh - r.top) / Math.max(1, r.height)));
        el.style.setProperty("--rise", `${((1 - seen) * 60).toFixed(1)}px`);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    // Pager scroll spy (home only renders the pager).
    const dots = [...document.querySelectorAll<HTMLAnchorElement>(".pager a")];
    const spy = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const id = e.target.id;
          dots.forEach((d) => d.setAttribute("aria-current", d.hash === `#${id}` ? "true" : "false"));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    dots.forEach((d) => {
      const t = document.getElementById(d.hash.slice(1));
      if (t) spy.observe(t);
    });

    if (reduced) {
      root.classList.remove("motion");
      return () => {
        window.removeEventListener("scroll", onScroll);
        spy.disconnect();
      };
    }
    root.classList.add("motion");

    const vh = () => window.innerHeight || 800;
    document.querySelectorAll<HTMLElement>(AUTO).forEach((el) => {
      if (el.hasAttribute("data-reveal") || el.closest("[data-reveal]")) return;
      if (el.getBoundingClientRect().top < vh()) return;
      el.setAttribute("data-reveal", "auto");
    });

    const io = new IntersectionObserver(
      (entries) => {
        let k = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          io.unobserve(el);
          if (el.dataset.reveal === "auto") el.style.setProperty("--delay", `${Math.min(k++, 5) * 80}ms`);
          el.classList.add("in");
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    const SEL = "[data-reveal],[data-stripe],[data-bars],[data-wipe],[data-rows]";
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list)
        m.addedNodes.forEach((n) => {
          if (n instanceof HTMLElement) {
            if (n.matches(SEL) && !watched.has(n)) {
              watched.add(n);
              io.observe(n);
            }
            observe(n);
          }
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    // A hidden tab may never deliver intersection callbacks: show everything when the page is hidden.
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
      document.querySelectorAll<HTMLElement>(".reveal-text .w").forEach((w) => w.style.setProperty("--o", "1"));
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      spy.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path]);

  return null;
}
