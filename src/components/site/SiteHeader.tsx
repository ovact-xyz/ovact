"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/config/nav";
import { MarkGlyph, Wordmark } from "@/components/site/Mark";
import { CloseIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CaBox } from "@/components/site/CaCopy";
import { useChain } from "@/components/site/useChain";

/*
 * The reference's navigation: a centred logo at the top that scrolls away, and a floating pill fixed at the bottom centre with
 * the links and the light call to action (here the wallet). On the home page the pill waits until the hero is passed, like the
 * reference; it steps aside over the footer's giant wordmark. Small screens get a single MENU pill that opens a sheet.
 */
export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(path === "/");
  const { data } = useChain();

  useEffect(() => {
    const on = () => {
      const foot = document.querySelector(".ft-word");
      const overFoot = foot ? foot.getBoundingClientRect().top < window.innerHeight - 40 : false;
      const onHero = path === "/" && window.scrollY < Math.min(520, window.innerHeight * 0.55);
      setAway(onHero || overFoot);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, [path]);

  const live = data?.block != null;
  return (
    <>
      <header className="tophd">
        <div className="wrap-wide tophd-in">
          <div className="side">
            <span className={`livechip ${live ? "" : "off"} hidden sm:inline-flex`} data-testid="head-block">
              <i />
              {live ? `Robinhood Chain · block ${data!.block!.toLocaleString("en-US")}` : "Robinhood Chain"}
            </span>
          </div>
          <Link href="/" aria-label="Ovact home" className="shrink-0">
            <Wordmark size={24} />
          </Link>
          <div className="side r">
            <CaBox compact testid="ca-pill" className="hidden max-w-[240px] md:flex" />
          </div>
        </div>
      </header>

      {open ? (
        <nav className="pill-sheet" aria-label="Main (small screens)" data-testid="menu">
          {[{ href: "/", label: "Home" }, ...NAV].map((n) => (
            <Link key={n.href} className="item" href={n.href} aria-current={path === n.href ? "page" : undefined} onClick={() => setOpen(false)}>
              {n.label}
            </Link>
          ))}
          <CaBox testid="menu-ca" className="mt-2" />
        </nav>
      ) : null}

      <div className={`pill ${away && !open ? "away" : ""}`} data-testid="pill-nav">
        <Link href="/" className="home" aria-label="Ovact home">
          <MarkGlyph size={20} />
        </Link>
        <nav aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href || path.startsWith(`${n.href}/`) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <button type="button" className="menu" aria-expanded={open} aria-label={open ? "Close the menu" : "Open the menu"} onClick={() => setOpen((v) => !v)} data-testid="menu-open">
          {open ? <CloseIcon size={14} /> : <span aria-hidden="true">⋮⋮</span>}
          MENU
        </button>
        <NavWallet label="Connect wallet" />
      </div>
    </>
  );
}
