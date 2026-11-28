import type { Metadata } from "next";
import { ForwardBook } from "@/components/forward/ForwardBook";
import { PageHead } from "@/components/site/PageHead";
import { readBook } from "@/lib/server/book";
import { pageMeta } from "@/lib/seo";
import { bookLive } from "@/config/contracts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const metadata: Metadata = pageMeta({
  path: "/forward",
  title: "Forward tests on chain | Ovact",
  description: bookLive()
    ? "Paper Protective Put runs committed to OvactPaperBook before expiry, settled from the Chainlink round current at expiry, counted in public tallies. No funds move."
    : "How forward tests will work: paper Protective Put runs committed to OvactPaperBook before expiry and settled from the Chainlink round current at expiry. The contract is not deployed yet; no funds move.",
});

export default async function ForwardPage() {
  const initial = await readBook().catch(() => null);
  return (
    <>
      <PageHead
        kicker="Forward tests · OvactPaperBook"
        title="Results that cannot be picked afterwards."
        lead={
          bookLive()
            ? "Each run below was committed before its expiry. The contract read the entry price from the Chainlink feed, and settlement uses the round that was current at expiry. No funds, no edits, no cancel."
            : "Once OvactPaperBook is deployed, each run here is committed before its expiry: the contract reads the entry price from the Chainlink feed, and settlement uses the round that was current at expiry. No funds, no edits, no cancel."
        }
      />
      <section className="pb-28">
        <div className="wrap">
          <ForwardBook initial={initial} />
        </div>
      </section>
    </>
  );
}
