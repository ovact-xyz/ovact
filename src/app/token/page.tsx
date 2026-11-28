import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { Tag } from "@/components/site/Kicker";
import { CaBox } from "@/components/site/CaCopy";
import { Roll } from "@/components/site/Roll";
import { BRAND, CHAIN, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol} | Ovact`,
  description: `${BRAND.symbol} is the community token of Ovact on ${CHAIN.name}. Runs, the model and forward tests work without it; token features are Concepts.`,
});

const FEATURES = [
  { t: "Longer history", d: "Runs over more than 180 days, and over the whole feed history at once." },
  { t: "Many scenarios at once", d: "The same agent run over several start dates or strikes side by side." },
  { t: "More agent capacity", d: "More saved runs and more forward tests tracked per wallet on the site." },
];

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  return (
    <>
      <PageHead
        kicker="Token"
        title={`${BRAND.symbol}, the community token.`}
        lead={`Token name ${BRAND.tokenName}, ticker ${BRAND.symbol}, on ${CHAIN.name} (gas ETH). Launchpad: ${TOKEN.isLive ? "Pons" : "TBA"}.`}
      />
      <div className="wrap grid max-w-[900px] grid-cols-1 gap-6 pb-28">
        <div className="panel grid grid-cols-1 gap-4">
          <div className="flex items-center gap-4">
            <img src="/brand/mark-tile.webp?v=25f1d68e" alt={`${BRAND.symbol} token logo`} width={56} height={56} className="rounded-xl" data-testid="token-logo" />
            <div>
              <p className="ink m-0 font-medium">{BRAND.tokenName}</p>
              <p className="small m-0">{BRAND.symbol}</p>
            </div>
          </div>
          <p className="kick m-0">Contract address</p>
          <CaBox testid="token-ca" />
          <p className="small m-0">
            {TOKEN.isLive ? "This is the only address of the token. Anything else using the name is not it." : "Not published yet. Until it is, any address claiming to be the token is not it."}{" "}
            {BRAND.name} never sends direct messages first.
          </p>
          <div className="flex flex-wrap gap-3">
            <a className="btn light sm" href={buyUrl()} target="_blank" rel="noreferrer">
              <Roll text={TOKEN.isLive ? "Open on the launchpad" : "At launch"} />
            </a>
            {chart ? (
              <a className="btn dark sm" href={chart} target="_blank" rel="noreferrer">
                <Roll text="Chart on DEXTools" />
              </a>
            ) : null}
          </div>
        </div>
        <div className="panel" id="features">
          <div className="panel-title">
            <h2 className="h3">Token features</h2>
            <Tag kind="concept" />
          </div>
          <ul className="rules-list">
            {FEATURES.map((f, i) => (
              <li key={f.t}>
                <span className="rulechip justify-center">T{i + 1}</span>
                <span>
                  <b>{f.t}.</b> {f.d}
                </span>
              </li>
            ))}
          </ul>
          <p className="small mt-4">
            None of these is built. The basic run, the decision log, the premium model and forward tests work without {BRAND.symbol} and will
            keep working without it: the product has to prove itself through the quality of its runs and explanations. {BRAND.symbol} is a
            community token; nothing here is a promise of price, returns or any payout, and nothing here is advice. Simulated results do not
            predict real trading results.
          </p>
          <Link className="link small" href="/run">
            Open a run, no token needed
          </Link>
        </div>
      </div>
    </>
  );
}
