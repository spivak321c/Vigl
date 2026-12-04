import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePolicy, DEFAULT_POLICY } from "../src/policy.js";

test("allows a trade that's within every threshold", () => {
  const ctx = {
    priceImpactPct: 0.49,
    poolLiquidityUsd: 48_235_110,
    topHolderPct: 6.12,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    sources: { price: {}, pool: {}, holders: {}, mintState: {} },
  };
  const result = evaluatePolicy(ctx, DEFAULT_POLICY);
  assert.equal(result.verdict, "ALLOW");
});

test("blocks on price impact alone", () => {
  const ctx = {
    priceImpactPct: 11.1,
    poolLiquidityUsd: 1_000_000,
    topHolderPct: 2,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    sources: { price: {}, pool: {}, holders: {}, mintState: {} },
  };
  const result = evaluatePolicy(ctx, DEFAULT_POLICY);
  assert.equal(result.verdict, "BLOCK");
  assert.ok(result.reasons.some((r) => r.includes("off Coingecko's onchain fair value")));
});

test("blocks on a live mint authority even when every other check passes", () => {
  const ctx = {
    priceImpactPct: 0.1,
    poolLiquidityUsd: 1_000_000,
    topHolderPct: 2,
    mintAuthorityActive: true,
    freezeAuthorityActive: false,
    sources: { price: {}, pool: {}, holders: {}, mintState: {} },
  };
  const result = evaluatePolicy(ctx, DEFAULT_POLICY);
  assert.equal(result.verdict, "BLOCK");
  assert.ok(result.reasons.some((r) => r.includes("Mint authority is still active")));
});

test("warns, but does not block, on moderate holder concentration", () => {
  const ctx = {
    priceImpactPct: 0.1,
    poolLiquidityUsd: 1_000_000,
    topHolderPct: 20,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    sources: { price: {}, pool: {}, holders: {}, mintState: {} },
  };
  const result = evaluatePolicy(ctx, DEFAULT_POLICY);
  assert.equal(result.verdict, "WARN");
});

test("every trace row carries its data source", () => {
  const ctx = {
    priceImpactPct: 0.1,
    sources: { price: { provider: "coingecko:onchain_simple_price" } },
  };
  const result = evaluatePolicy(ctx, DEFAULT_POLICY);
  assert.equal(result.trace[0].source.provider, "coingecko:onchain_simple_price");
});
