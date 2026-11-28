import { BRAND, isAddress } from "@/config/brand";

/*
 * Ovact's own contract on Robinhood Chain (chain 4663).
 *   book  OvactPaperBook (+ internal library OvactPayoffMath, inlined): forward-test commitments of paper Protective Put runs.
 *         Reads entry prices from the Chainlink feeds fixed at deployment (src/config/feeds.ts), settles from the round current
 *         at expiry, keeps running tallies per author and per notebook. Holds no funds; no owner, admin, fee or upgrade.
 * NOT DEPLOYED YET: the owner deploys it from the local /deploy page, then puts the address, block and tx here.
 * Check a deployment yourself: `npm run verify-deployment -- --book <address> --book-tx <tx>` prints MATCH.
 * Everything else on the site (the run log, the model, the feeds) works without it.
 */
const DEPLOYED = {
  book: "TBA",
  /** Block of the deployment transaction (log scans start here). */
  block: 0,
  /** Creation transaction. */
  tx: "",
};

/**
 * Local tests only: NEXT_PUBLIC_OVACT_TEST_CONTRACTS='{"book":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_OVACT_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.book) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const bookLive = () => isAddress(CONTRACTS.book);
export const CONTRACT_NAME = "OvactPaperBook" as const;

/** The on-chain forward-test claim, worded from the deploy state so no copy promises a contract that is not live yet. */
export const forwardClaim = () =>
  bookLive()
    ? "A forward test can be committed on chain before expiry, so its result cannot be picked afterwards."
    : `Forward tests are committed on chain once ${CONTRACT_NAME} is deployed.`;

/** BRAND.description plus the forward-test sentence that matches the deploy state. */
export const siteDescription = () => `${BRAND.description} ${forwardClaim()}`;
