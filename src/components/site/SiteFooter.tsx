import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CaBox } from "@/components/site/CaCopy";
import { Clocks } from "@/components/site/Clocks";
import { MarkGlyph } from "@/components/site/Mark";
import { Roll } from "@/components/site/Roll";
import { ArrowUpRight, GithubIcon, XIcon } from "@/components/site/Icons";

/* The reference's footer: centred mark, links, the light call to action, two live clocks, a fine print line, and a giant
 * gradient wordmark rising from the bottom edge. */
export function SiteFooter() {
  return (
    <footer className="ft" data-testid="footer">
      <div className="glow g1" aria-hidden="true" style={{ top: "auto", bottom: -80 }} />
      <div className="wrap relative">
        <Link href="/" aria-label="Ovact home" className="inline-flex text-[var(--ink)]">
          <MarkGlyph size={40} />
        </Link>
        <p className="lead mx-auto mt-4 max-w-[520px]">
          {BRAND.slogan} {BRAND.tagline}
        </p>
        <nav className="ft-links mt-6" aria-label="Footer">
          <Link href="/run">Run</Link>
          <Link href="/forward">Forward tests</Link>
          <Link href="/method">Method</Link>
          <Link href="/token">{BRAND.symbol}</Link>
          <a href="/api/proof">Proof (JSON)</a>
          <a href="/llms.txt">llms.txt</a>
          <a href={CHAIN.explorer} target="_blank" rel="noreferrer">
            Explorer
          </a>
        </nav>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/run" className="btn light sm">
            <Roll text="Open the run log" />
            <span className="arr">
              <ArrowUpRight size={13} />
            </span>
          </Link>
          <a href={BRAND.x} target="_blank" rel="noreferrer" className="btn dark sm" aria-label={`${BRAND.name} on X`}>
            <XIcon size={14} /> {BRAND.xHandle}
          </a>
          {hasGithub ? (
            <a href={BRAND.github} target="_blank" rel="noreferrer" className="btn dark sm" aria-label="Source on GitHub">
              <GithubIcon size={15} /> Source
            </a>
          ) : null}
        </div>
        <div className="mx-auto mt-6 max-w-[560px]">
          <CaBox testid="footer-ca" />
        </div>
        <div className="mt-8">
          <Clocks />
        </div>
        <hr className="rule mt-10" />
        <p className="fine mx-auto mt-6 max-w-[760px]">
          © 2026 {BRAND.name}. Paper only: no venue, no real-money orders, no deposits. Premiums are modelled with Black-Scholes, not
          quoted. Simulated results are not future results and nothing here is investment advice. Stock tokens are tokens on{" "}
          {CHAIN.name}, not shares. Not affiliated with Robinhood or Chainlink.
        </p>
      </div>
      <div className="ft-word" aria-hidden="true" data-rise="">
        Ovact
      </div>
    </footer>
  );
}
