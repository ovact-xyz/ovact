import assert from "node:assert/strict";
import { test } from "node:test";
import { hedgeNetText, proxyRoundId } from "./format";

test("hedge net result is worded by sign, never a negative cost", () => {
  assert.equal(hedgeNetText(400, 100), "net cost of the hedge $300.00");
  assert.equal(hedgeNetText(244.62, 2000), "net gain from the hedge $1,755.38");
  assert.equal(hedgeNetText(100, 100), "the puts paid back their premiums: net $0.00");
  assert.ok(!hedgeNetText(1, 5000).includes("-"));
});

test("proxy round id puts the phase above the aggregator round", () => {
  assert.equal(proxyRoundId(1, 1888), "18446744073709553504");
  assert.equal(proxyRoundId(0, 7), "7");
});
