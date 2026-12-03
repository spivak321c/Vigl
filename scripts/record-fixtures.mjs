/**
 * Captures real Coingecko + Solana responses and writes them as a fixture file shaped exactly
 * like demo/fixtures/*.json, with a real recordedAt timestamp. Run this once you have an
 * Analyst API key, so the offline demo can replay real data instead of the illustrative
 * placeholders that ship in this repo.
 *
 * Usage:
 *   npm run record-fixtures -- <solana-mint-address> <pool-address> <outputAmountTokens> <quotedOutputUsd> <outFile>
 */
import "dotenv/config";
import fs from "node:fs";
import { CoingeckoClient } from "../src/coingecko.js";
import { SolanaReader } from "../src/solana.js";

async function main() {
  const [mint, pool, amountTokens, quotedUsd, outFile = "demo/fixtures/recorded-trade.json"] = process.argv.slice(2);
  if (!mint || !pool || !amountTokens || !quotedUsd) {
    console.error(
      "Usage: npm run record-fixtures -- <mint> <pool> <outputAmountTokens> <quotedOutputUsd> [outFile]"
    );
    process.exit(2);
  }
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    console.error("Set COINGECKO_API_KEY in .env first.");
    process.exit(2);
  }

  const cg = new CoingeckoClient({ apiKey, plan: process.env.COINGECKO_PLAN || "demo" });
  const sol = new SolanaReader({ rpcUrl: process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com" });

  const recordedAt = new Date().toISOString();
  const [price, poolRes, holders, mintState] = await Promise.all([
    cg.onchainTokenPrice("solana", mint),
    cg.onchainPool("solana", pool),
    cg.onchainTopHolders("solana", mint),
    sol.mintAuthorityState(mint),
  ]);

  const fixture = {
    label: `Recorded live on ${recordedAt}`,
    recordedAt,
    trade: {
      outputMint: mint,
      poolAddress: pool,
      outputAmountTokens: Number(amountTokens),
      quotedOutputUsd: Number(quotedUsd),
    },
    coingecko: {
      recordedAt,
      [`token_price:solana:${mint}`]: price.data,
      [`pool:solana:${pool}`]: poolRes.data,
      [`top_holders:solana:${mint}`]: holders.data,
    },
    solana: {
      [`mint:${mint}`]: {
        mintAuthorityActive: mintState.mintAuthorityActive,
        freezeAuthorityActive: mintState.freezeAuthorityActive,
        program: mintState.program,
      },
    },
  };

  fs.writeFileSync(outFile, JSON.stringify(fixture, null, 2));
  console.log(`Wrote real, live-captured fixture to ${outFile}`);
}

main().catch((err) => {
  console.error("Failed to record fixtures:", err.message);
  process.exit(1);
});
