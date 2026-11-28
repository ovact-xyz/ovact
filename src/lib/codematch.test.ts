import assert from "node:assert/strict";
import { test } from "node:test";
import { runtimeMatches } from "./codematch";

test("runtime match is exact, case-insensitive, and unknown when no code was read", () => {
  assert.equal(runtimeMatches("0xAbCd", "0xabcd"), true);
  assert.equal(runtimeMatches("0xabcd", "0xabce"), false);
  assert.equal(runtimeMatches("0xabcd00", "0xabcd"), false);
  assert.equal(runtimeMatches("0x", "0xabcd"), null);
  assert.equal(runtimeMatches(null, "0xabcd"), null);
});
