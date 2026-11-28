/* Reason bits of OvactPaperBook.checkCommit / checkSettle, in plain words. Same values as the contract constants. */

export const COMMIT_BITS: [number, string][] = [
  [1 << 0, "This feed is not one of the book's feeds."],
  [1 << 1, "Tenor must be 1 to 365 days."],
  [1 << 2, "Strike must be 50% to 120% of the entry price."],
  [1 << 3, "Premium must be above zero and not above the strike."],
  [1 << 4, "An in-the-money put cannot cost less than its intrinsic value."],
  [1 << 5, "Virtual capital must be $1 to $1,000,000,000."],
  [1 << 6, "Volatility must be above 0% and at most 500%."],
  [1 << 7, "Rate must be at most 50%."],
  [1 << 8, "That notebook does not exist."],
  [1 << 9, "You are not the owner or a writer of that notebook."],
  [1 << 10, "The feed's latest round could not be read."],
  [1 << 11, "The feed's latest round is older than the book allows (stock feeds pause outside US market hours)."],
];

export const SETTLE_BITS: [number, string][] = [
  [1 << 0, "No run with that number."],
  [1 << 1, "Already settled."],
  [1 << 2, "Not expired yet."],
  [1 << 3, "That round could not be read."],
  [1 << 4, "That round was published after expiry."],
  [1 << 5, "That round is older than the entry round."],
  [1 << 6, "A later round was still published before expiry; that one is the price at expiry."],
  [1 << 7, "That round is not the last one before expiry."],
];

export function reasons(bits: bigint | number, table: [number, string][]): string[] {
  const b = BigInt(bits);
  return table.filter(([bit]) => (b & BigInt(bit)) !== 0n).map(([, t]) => t);
}
