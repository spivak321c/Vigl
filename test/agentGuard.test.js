import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { withTradeGate } from "../src/agentGuard.js";
import { DEFAULT_POLICY } from "../src/policy.js";

const safe = JSON.parse(fs.readFileSync(new URL("../demo/fixtures/safe-trade.json", import.meta.url), "utf8"));
const risky = JSON.parse(fs.readFileSync(new URL("../demo/fixtures/risky-trade.json", import.meta.url), "utf8"));
const fixtureOptions = (fixture, extra = {}) => ({
  fixtures: { coingecko: fixture.coingecko, solana: fixture.solana, recordedAt: fixture.recordedAt },
  ...extra
});

test("BLOCK never invokes the agent execution callback", async () => {
  let invoked = false;
  const result = await withTradeGate(risky.trade, async () => { invoked = true; }, fixtureOptions(risky));
  assert.equal(result.decision.verdict, "BLOCK");
  assert.equal(result.executed, false);
  assert.equal(invoked, false);
});

test("WARN never invokes the callback unless explicitly permitted", async () => {
  let invoked = false;
  const policy = { ...DEFAULT_POLICY, warnPriceImpactPct: 0.1 };
  const result = await withTradeGate(safe.trade, async () => { invoked = true; }, fixtureOptions(safe, { policy }));
  assert.equal(result.decision.verdict, "WARN");
  assert.equal(result.executed, false);
  assert.equal(invoked, false);
});

test("ALLOW invokes the callback and returns its result", async () => {
  let invoked = false;
  const result = await withTradeGate(safe.trade, async ({ decision }) => {
    invoked = true;
    return "mock-signature-for-test-" + decision.verdict;
  }, fixtureOptions(safe));
  assert.equal(result.decision.verdict, "ALLOW");
  assert.equal(result.executed, true);
  assert.equal(result.execution, "mock-signature-for-test-ALLOW");
  assert.equal(invoked, true);
});

test("explicit allowWarn permits a WARN callback only when opted in", async () => {
  const policy = { ...DEFAULT_POLICY, warnPriceImpactPct: 0.1 };
  const result = await withTradeGate(safe.trade, async () => "approved", fixtureOptions(safe, { policy, allowWarn: true }));
  assert.equal(result.decision.verdict, "WARN");
  assert.equal(result.executed, true);
  assert.equal(result.execution, "approved");
});
