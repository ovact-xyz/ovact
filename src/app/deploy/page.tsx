import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DeployPanel } from "@/components/deploy/DeployPanel";

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deploy (local)", robots: { index: false, follow: false } };

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <section className="pagehead">
      <div className="wrap relative">
        <p className="kick m-0">Owner tool · localhost only</p>
        <h1 className="h2 mt-4">Deploy OvactPaperBook</h1>
        <p className="lead mt-4 max-w-[760px]">
          One transaction from your own wallet on Robinhood Chain. The constructor gets the six Chainlink feeds and their maximum ages from
          src/config/feeds.ts; nothing else is configurable and nothing can be changed afterwards.
        </p>
        <div className="mt-8">
          <DeployPanel />
        </div>
      </div>
    </section>
  );
}
