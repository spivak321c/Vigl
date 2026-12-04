import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkTrade } from "../src/checkTrade.js";

const fixture = JSON.parse(
  fs.readFileSync(new URL("../demo/fixtures/safe-trade.json", import.meta.url), "utf8")
);

// Regression: live CoinGecko responses ({ data: { attributes } }) must parse the same way
// as fixtures. Previously the parsers read one `.data` level too shallow, so every live
// CoinGecko signal came back "unavailable" and every live check returned BLOCK.
test("live-shaped CoinGecko responses are parsed into signals (not fail-closed)", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    const key = u.includes("token_price")
      ? `token_price:solana:${fixture.trade.outputMint}`
      : u.includes("top_holders")
        ? `top_holders:solana:${fixture.trade.outputMint}`
        : `pool:solana:${fixture.trade.poolAddress}`;
    return { ok: true, json: async () => fixture.coingecko[key], text: async () => "" };
  };
  try {
    const result = await checkTrade(fixture.trade, {
      apiKey: "test-key",
      fixtures: { solana: fixture.solana },
    });
    assert.equal(result.sources.price.mode, "live");
    assert.equal(result.verdict, "ALLOW");
    assert.ok(result.fairPrice > 0);
    assert.ok(result.pool.reserveUsd > 0);
    assert.ok(result.holder.topHolderPct > 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});
