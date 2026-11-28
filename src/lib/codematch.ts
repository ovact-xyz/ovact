/** True when code read from chain equals the expected runtime byte for byte (case-insensitive hex); null when nothing was read. */
export function runtimeMatches(onChain: unknown, expected: string): boolean | null {
  if (typeof onChain !== "string" || !/^0x([0-9a-fA-F]{2})+$/.test(onChain)) return null;
  return onChain.toLowerCase() === expected.toLowerCase();
}
