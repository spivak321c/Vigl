#!/usr/bin/env node
/** Offline policy demos and optional live checks. The devnet operation is a tiny SOL transfer, not a swap. */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Connection, Keypair, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { withTradeGate } from "../src/agentGuard.js";

const __dirname=path.dirname(fileURLToPath(import.meta.url));
function loadFixture(name) {
  return JSON.parse(fs.readFileSync(path.join(__dirname,"fixtures",name+"-trade.json"),"utf8"));
}
function printTrace(result) {
  console.log("\n"+result.verdict+"\n");
  for(const reason of result.reasons) console.log("  - "+reason);
  console.log("\n  evidence trace:");
  for(const row of result.trace) {
    const value=row.value===null||row.value===undefined?"unavailable":typeof row.value==="boolean"?String(row.value):String(row.value)+(row.unit==="%"?"%":row.unit==="USD"?" USD":"");
    console.log("    ["+row.level.padEnd(5)+"] "+row.check.padEnd(23)+" = "+value+" · "+row.source.provider+" ("+row.source.mode+")");
  }
  console.log("");
}
async function maybeSignDemoTransfer() {
  if(process.env.DEMO_DEVNET_SIGN!=="1") {
    console.log("  Policy gate passed. Devnet transfer is disabled by default.");
    console.log("  Set DEMO_DEVNET_SIGN=1 to send a tiny native SOL devnet transfer (not a swap).\n");
    return;
  }
  const connection=new Connection("https://api.devnet.solana.com","confirmed");
  const payer=Keypair.generate();
  const airdrop=await connection.requestAirdrop(payer.publicKey,1_000_000);
  await connection.confirmTransaction(airdrop,"confirmed");
  const recipient=Keypair.generate().publicKey;
  const tx=new Transaction().add(SystemProgram.transfer({fromPubkey:payer.publicKey,toPubkey:recipient,lamports:1000}));
  const signature=await sendAndConfirmTransaction(connection,tx,[payer]);
  console.log("  Confirmed devnet transfer: https://explorer.solana.com/tx/"+signature+"?cluster=devnet\n");
}
async function assess(trade, options={}) {
  const gated=await withTradeGate(trade,async()=>maybeSignDemoTransfer(),{
    ...options,
    allowWarn:process.env.DEMO_ALLOW_WARN==="1"
  });
  printTrace(gated.decision);
  if(!gated.executed) {
    console.log("  Execution callback was not called. " + gated.decision.verdict + " requires review or blocks execution.\n");
  }
  return gated;
}
async function main() {
  const args=process.argv.slice(2), fixturesIndex=args.indexOf("--fixtures");
  if(fixturesIndex!==-1) {
    const name=args[fixturesIndex+1]||"safe";
    if(name!=="safe"&&name!=="risky") throw new Error("Fixture must be 'safe' or 'risky'.");
    const fixture=loadFixture(name);
    console.log("\n=== Vigil offline policy demo ===\nScenario: "+fixture.label);
    const gated=await assess(fixture.trade,{fixtures:{coingecko:fixture.coingecko,solana:fixture.solana,recordedAt:fixture.recordedAt}});
    process.exitCode=gated.decision.verdict==="BLOCK"?1:gated.decision.verdict==="WARN"&&!gated.executed?2:0;
    return;
  }
  const liveIndex=args.indexOf("--live");
  if(liveIndex!==-1) {
    const [mint,pool,amount,quote]=args.slice(liveIndex+1);
    const gated=await assess({outputMint:mint,poolAddress:pool,outputAmountTokens:Number(amount),quotedOutputUsd:Number(quote)});
    process.exitCode=gated.decision.verdict==="BLOCK"?1:gated.decision.verdict==="WARN"&&!gated.executed?2:0;
    return;
  }
  console.log("Usage: npm run demo:risky | npm run demo:safe | npm run demo:live -- <mint> <pool> <outputAmountTokens> <quotedOutputUsd>");
  process.exitCode=2;
}
main().catch((error)=>{console.error("Fatal:",error.message);process.exitCode=1;});
