import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkTrade } from "../src/checkTrade.js";

const safe = JSON.parse(fs.readFileSync(new URL("../demo/fixtures/safe-trade.json", import.meta.url), "utf8"));
const risky = JSON.parse(fs.readFileSync(new URL("../demo/fixtures/risky-trade.json", import.meta.url), "utf8"));
const options = (fixture) => ({fixtures:{coingecko:fixture.coingecko,solana:fixture.solana,recordedAt:fixture.recordedAt}});

test("safe fixture produces ALLOW with five sourced signals", async () => {
  const result = await checkTrade(safe.trade,options(safe));
  assert.equal(result.verdict,"ALLOW"); assert.equal(result.dataMode,"fixture");
  assert.equal(result.trace.length,5); assert.ok(result.trace.every((row)=>row.source?.provider));
});
test("risky fixture produces BLOCK with traceable reasons", async () => {
  const result = await checkTrade(risky.trade,options(risky));
  assert.equal(result.verdict,"BLOCK"); assert.equal(result.trace.length,5); assert.ok(result.reasons.length>=3);
});
test("missing market data fails closed instead of silently passing", async () => {
  const result = await checkTrade({outputMint:"zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",poolAddress:"zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",outputAmountTokens:1,quotedOutputUsd:1},{apiKey:""});
  assert.equal(result.verdict,"BLOCK"); assert.ok(result.trace.some((row)=>row.unavailable));
  assert.ok(result.reasons.some((reason)=>reason.includes("unavailable")));
});
test("rejects non-positive trade amounts before making external calls", async () => {
  await assert.rejects(()=>checkTrade({...safe.trade,outputAmountTokens:0},options(safe)),/finite positive number/);
});
