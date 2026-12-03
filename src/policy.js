/**
 * Deterministic, explainable policy. All five signals are required.
 * An unavailable signal is not safe-by-default: it produces an explicit BLOCK row.
 */
export const DEFAULT_POLICY = {
  maxPriceImpactPct: 3.0,
  warnPriceImpactPct: 1.0,
  minPoolLiquidityUsd: 20_000,
  warnPoolLiquidityUsd: 75_000,
  maxTopHolderPct: 30,
  warnTopHolderPct: 15,
  blockOnLiveMintAuthority: true,
  blockOnLiveFreezeAuthority: true,
};

export function evaluatePolicy(ctx, policy = DEFAULT_POLICY) {
  const trace = [];
  const reasons = [];
  let verdict = "ALLOW";
  const escalate = (level) => {
    if (level === "BLOCK") verdict = "BLOCK";
    else if (level === "WARN" && verdict === "ALLOW") verdict = "WARN";
  };
  const sourceFor = (key) => ctx.sources?.[key] || { provider: "unknown", endpoint: "unknown", mode: "unknown" };

  if (!isFiniteNumber(ctx.priceImpactPct)) {
    missing("price_impact", "Coingecko price comparison", "%", sourceFor("price"));
  } else {
    let level = "OK";
    const deviation = Math.abs(ctx.priceImpactPct);
    if (deviation >= policy.maxPriceImpactPct) {
      level = "BLOCK";
      reasons.push("Quoted output is " + ctx.priceImpactPct.toFixed(2) + "% off Coingecko's onchain fair value (block limit " + policy.maxPriceImpactPct + "%).");
    } else if (deviation >= policy.warnPriceImpactPct) {
      level = "WARN";
      reasons.push("Quoted output is " + ctx.priceImpactPct.toFixed(2) + "% off fair value (warning limit " + policy.warnPriceImpactPct + "%).");
    }
    escalate(level);
    trace.push({ check: "price_impact", level, value: round(ctx.priceImpactPct, 3), unit: "%", threshold: policy.maxPriceImpactPct, source: sourceFor("price") });
  }

  if (!isFiniteNumber(ctx.poolLiquidityUsd)) {
    missing("pool_liquidity", "Coingecko pool liquidity", "USD", sourceFor("pool"));
  } else {
    let level = "OK";
    if (ctx.poolLiquidityUsd < policy.minPoolLiquidityUsd) {
      level = "BLOCK";
      reasons.push("Pool liquidity is $" + fmt(ctx.poolLiquidityUsd) + ", below the $" + fmt(policy.minPoolLiquidityUsd) + " floor.");
    } else if (ctx.poolLiquidityUsd < policy.warnPoolLiquidityUsd) {
      level = "WARN";
      reasons.push("Pool liquidity is thin: $" + fmt(ctx.poolLiquidityUsd) + ".");
    }
    escalate(level);
    trace.push({ check: "pool_liquidity", level, value: round(ctx.poolLiquidityUsd, 2), unit: "USD", threshold: policy.minPoolLiquidityUsd, source: sourceFor("pool") });
  }

  if (!isFiniteNumber(ctx.topHolderPct)) {
    missing("holder_concentration", "Coingecko top-holder concentration", "%", sourceFor("holders"));
  } else {
    let level = "OK";
    if (ctx.topHolderPct >= policy.maxTopHolderPct) {
      level = "BLOCK";
      reasons.push("Largest non-pool holder controls " + ctx.topHolderPct.toFixed(1) + "% of supply (block limit " + policy.maxTopHolderPct + "%).");
    } else if (ctx.topHolderPct >= policy.warnTopHolderPct) {
      level = "WARN";
      reasons.push("Holder concentration is elevated: top holder owns " + ctx.topHolderPct.toFixed(1) + "%.");
    }
    escalate(level);
    trace.push({ check: "holder_concentration", level, value: round(ctx.topHolderPct, 2), unit: "%", threshold: policy.maxTopHolderPct, source: sourceFor("holders") });
  }

  checkAuthority("mint_authority", "Mint authority", ctx.mintAuthorityActive, policy.blockOnLiveMintAuthority, "Mint authority is still active on-chain; total supply may be inflated.", sourceFor("mintState"));
  checkAuthority("freeze_authority", "Freeze authority", ctx.freezeAuthorityActive, policy.blockOnLiveFreezeAuthority, "Freeze authority is still active on-chain; token accounts may be frozen.", sourceFor("mintState"));

  if (reasons.length === 0) reasons.push("All five required signals passed the configured policy.");
  return { verdict, reasons, trace, policy: { ...policy } };

  function missing(check, label, unit, source) {
    const detail = source.error ? " Upstream error: " + source.error : "";
    reasons.push(label + " is unavailable. The trade is blocked until this signal can be verified." + detail);
    trace.push({ check, level: "BLOCK", value: null, unit, unavailable: true, source });
    escalate("BLOCK");
  }

  function checkAuthority(check, label, value, blockEnabled, reason, source) {
    if (typeof value !== "boolean") {
      missing(check, label + " state from Solana RPC", "boolean", source);
      return;
    }
    const level = value && blockEnabled ? "BLOCK" : "OK";
    if (level === "BLOCK") reasons.push(reason);
    escalate(level);
    trace.push({ check, level, value, threshold: blockEnabled ? "must be revoked" : "informational", source });
  }
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}
function round(number, digits) {
  const factor = 10 ** digits;
  return Math.round(number * factor) / factor;
}
function fmt(number) {
  return Math.round(number).toLocaleString("en-US");
}
