import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { MARKETS } from "@/config/markets.generated";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} ${BRAND.tagline} A rule-based Protective Put agent (deterministic code, no language model) runs over real Chainlink price rounds on ${CHAIN.name} and logs every step: the rule that fired (R1 entry, R2 calm gate, R3 strike, R4 premium model, R5 budget breaker, R6 expiry, R7 roll, R8 end), the Chainlink round, the inputs and the modelled cost, next to holding alone. Premiums are Black-Scholes with visible inputs, never quotes. Paper only: no venue, no real money. Simulated results are not future results. Not affiliated with Robinhood.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas ETH`,
    `Markets (Chainlink feeds): ${MARKETS.map((m) => `${m.id} ${m.feed}`).join(", ")}`,
    `Run page: ${BRAND.url}/run (same query as the API)`,
    `Run API: GET ${BRAND.url}/api/run?market=ETH&days=90&tenor=30&otm=7&capital=10000&vol=realized&lookback=20&rate=4&gate=90&budget=8&roll=1 -> decision log, daily series, totals`,
    `Feed history: GET ${BRAND.url}/api/history?market=ETH -> [round, answer(8 decimals), updatedAt][]`,
    `Latest prices: GET ${BRAND.url}/api/latest`,
    `Forward tests: GET ${BRAND.url}/api/book`,
    `Proof (chain id, head block, contract, counts, commit): GET ${BRAND.url}/api/proof`,
    `Method: ${BRAND.url}/method`,
    `OvactPaperBook: ${bookLive() ? `${CONTRACTS.book} (deploy block ${CONTRACTS.block}, ${CHAIN.explorer}/address/${CONTRACTS.book})` : "not deployed yet"}`,
    ...(hasGithub ? [`Source code: ${BRAND.github}`] : []),
    ...(BRAND.hasX ? [`X: ${BRAND.x}`] : []),
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
