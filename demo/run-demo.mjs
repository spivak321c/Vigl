#!/usr/bin/env node
/**
 * Vigil demo agent.
 *
 * A toy "trading agent" that proposes a swap, asks Vigil to check it against live Coingecko
 * data and live Solana mint state, and only signs a transaction when Vigil says ALLOW or WARN.
 * A BLOCK verdict means the transaction is never built, let alone signed.
 *
 * Usage:
 *   node demo/run-demo.mjs --fixtures safe     # offline demo, clean trade -> ALLOW -> signs on devnet
 *   node demo/run-demo.mjs --fixtures risky    # offline demo, bad trade -> BLOCK -> refuses to sign
 *   node demo/run-demo.mjs --live <mint> <pool> <outputAmountTokens> <quotedOutputUsd>
 *                                               # real Coingecko + real Solana RPC, needs COINGECKO_API_KEY
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Connection, Keypair, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { checkTrade } from "../src/checkTrade.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadFixture(name) {
  const file = path.join(__dirname, "fixtures", `${name}-trade.json`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function printTrace(result) {
  const badge = { ALLOW: "✅ ALLOW", WARN: "⚠️  WARN", BLOCK: "⛔ BLOCK" }[result.verdict];
  console.log(`\n${badge}\n`);
  for (const r of result.reasons) console.log(`  • ${r}`);
  console.log("\n  trace:");
  for (const t of result.trace) {
    const val = typeof t.value === "boolean" ? (t.value ? "true" : "false") : `${t.value}${t.unit === "%" ? "%" : t.unit === "usd" ? " USD" : ""}`;
    console.log(`    [${t.level.padEnd(5)}] ${t.check.padEnd(22)} = ${String(val).padEnd(14)} source: ${t.source.provider} (${t.source.mode})`);
  }
  console.log("");
}

async function maybeSignOnDevnet(result) {
  if (result.verdict === "BLOCK") {
    console.log("  Vigil blocked this trade. The agent will NOT build or sign a transaction.\n");
    return;
  }
  console.log("  Vigil cleared this trade. Building a real devnet transaction to prove the agent signs for real...");
  try {
    const connection = new Connection("https://api.devnet.solana.com", "confirmed");
    const payer = Keypair.generate();
    const sig = await connection.requestAirdrop(payer.publicKey, 1_000_000); // 0.001 SOL, just enough for a memo-sized transfer
    await connection.confirmTransaction(sig, "confirmed");

    const recipient = Keypair.generate().publicKey; // demo recipient — stands in for the swap program/counterparty
    const tx = new Transaction().add(
      SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: recipient, lamports: 1000 })
    );
    const txSig = await sendAndConfirmTransaction(connection, tx, [payer]);
    console.log(`  ✔ Signed and confirmed on Solana devnet: https://explorer.solana.com/tx/${txSig}?cluster=devnet\n`);
  } catch (err) {
    console.log(`  (devnet signing skipped: ${err.message} — this only needs network access, the Vigil decision above is unaffected)\n`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const fixturesFlagIdx = args.indexOf("--fixtures");

  if (fixturesFlagIdx !== -1) {
    const which = args[fixturesFlagIdx + 1] || "safe";
    const fx = loadFixture(which);
    console.log(`\n=== Vigil — offline demo ("${which}") ===`);
    console.log(`Scenario: ${fx.label}`);
    console.log(`Trade: buy ${fx.trade.outputAmountTokens.toLocaleString()} tokens of ${fx.trade.outputMint}`);
    console.log(`       quoted at $${fx.trade.quotedOutputUsd.toFixed(2)} via pool ${fx.trade.poolAddress}`);

    const result = await checkTrade(fx.trade, {
      fixtures: { coingecko: fx.coingecko, solana: fx.solana, recordedAt: fx.recordedAt },
    });
    printTrace(result);
    await maybeSignOnDevnet(result);
    process.exit(result.verdict === "BLOCK" ? 1 : 0);
  }

  const liveFlagIdx = args.indexOf("--live");
  if (liveFlagIdx !== -1) {
    const [mint, pool, amountTokens, quotedUsd] = args.slice(liveFlagIdx + 1);
    if (!mint || !pool || !amountTokens || !quotedUsd) {
      console.error("Usage: node demo/run-demo.mjs --live <mint> <pool> <outputAmountTokens> <quotedOutputUsd>");
      process.exit(2);
    }
    console.log(`\n=== Vigil — live check ===`);
    const result = await checkTrade({
      outputMint: mint,
      poolAddress: pool,
      outputAmountTokens: Number(amountTokens),
      quotedOutputUsd: Number(quotedUsd),
    });
    printTrace(result);
    await maybeSignOnDevnet(result);
    process.exit(result.verdict === "BLOCK" ? 1 : 0);
  }

  console.log("Usage:\n  node demo/run-demo.mjs --fixtures safe\n  node demo/run-demo.mjs --fixtures risky\n  node demo/run-demo.mjs --live <mint> <pool> <outputAmountTokens> <quotedOutputUsd>");
  process.exit(2);
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
