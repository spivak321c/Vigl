/**
 * Independent pre-sign assessment. Missing or malformed evidence fails closed.
 */
import { CoingeckoClient } from "./coingecko.js";
import { SolanaReader } from "./solana.js";
import { evaluatePolicy, DEFAULT_POLICY } from "./policy.js";

const NETWORK = "solana";

export async function checkTrade(trade, opts = {}) {
  validateTrade(trade);
  const {
    apiKey = process.env.COINGECKO_API_KEY,
    plan = process.env.COINGECKO_PLAN || "demo",
    rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
    fixtures = null,
    policy = DEFAULT_POLICY,
  } = opts;

  const cg = new CoingeckoClient({ apiKey, plan, fixtures: fixtures?.coingecko });
  const sol = new SolanaReader({ rpcUrl, fixtures: fixtures?.solana });
  const { outputMint, poolAddress } = trade;

  const [priceRes, poolRes, holdersRes, mintState] = await Promise.all([
    capture(() => cg.onchainTokenPrice(NETWORK, outputMint)),
    capture(() => cg.onchainPool(NETWORK, poolAddress)),
    capture(() => cg.onchainTopHolders(NETWORK, outputMint)),
    capture(() => sol.mintAuthorityState(outputMint)),
  ]);

  const fairPrice = readFairPrice(priceRes.data, outputMint);
  const pool = readPool(poolRes.data);
  const holder = readTopHolder(holdersRes.data);
  const fairValueOutputUsd = fairPrice != null ? fairPrice * trade.outputAmountTokens : null;
  const priceImpactPct = fairValueOutputUsd != null && fairValueOutputUsd > 0
    ? ((trade.quotedOutputUsd - fairValueOutputUsd) / fairValueOutputUsd) * 100
    : null;

  const sources = {
    price: source("coingecko:onchain-token-price", priceRes, "/onchain/simple/networks/solana/token_price"),
    pool: source("coingecko:geckoterminal-pool", poolRes, "/onchain/networks/solana/pools"),
    holders: source("coingecko:top-holders", holdersRes, "/onchain/networks/solana/tokens/top_holders"),
    mintState: source("solana-rpc:mint-account", mintState, "getMint"),
  };
  const decision = evaluatePolicy({
    priceImpactPct,
    poolLiquidityUsd: pool.reserveUsd,
    topHolderPct: holder.topHolderPct,
    mintAuthorityActive: mintState.data?.mintAuthorityActive ?? null,
    freezeAuthorityActive: mintState.data?.freezeAuthorityActive ?? null,
    sources,
  }, policy);

  const modes = Object.values(sources).map((item) => item.mode);
  const dataMode = modes.every((mode) => mode === "fixture") ? "fixture"
    : modes.every((mode) => mode === "live") ? "live" : "partial";

  return {
    id: "vdl_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8),
    checkedAt: new Date().toISOString(), dataMode, trade, fairPrice,
    fairValueOutputUsd, pool, holder, sources, ...decision,
  };
}

function validateTrade(trade) {
  if (!trade || typeof trade !== "object" || Array.isArray(trade)) {
    throw new TypeError("Trade must be a JSON object.");
  }
  for (const field of ["outputMint", "poolAddress"]) {
    if (typeof trade[field] !== "string" || trade[field].trim().length < 20 || trade[field].trim().length > 64) {
      throw new TypeError(field + " must be an address between 20 and 64 characters.");
    }
  }
  for (const field of ["outputAmountTokens", "quotedOutputUsd"]) {
    if (typeof trade[field] !== "number" || !Number.isFinite(trade[field]) || trade[field] <= 0) {
      throw new TypeError(field + " must be a finite positive number.");
    }
  }
}

async function capture(fn) {
  try {
    const result = await fn();
    return { data: result, mode: result?.mode || "live", endpoint: result?.endpoint || "unknown", recordedAt: result?.recordedAt || null, error: null };
  } catch (error) {
    return { data: null, mode: "error", endpoint: "unavailable", recordedAt: null, error: String(error?.message || error || "Unknown error").slice(0, 240) };
  }
}

function source(provider, result, fallback) {
  return { provider, endpoint: result.endpoint || fallback, mode: result.mode, recordedAt: result.recordedAt, error: result.error };
}

function readFairPrice(data, mint) {
  const prices = data?.data?.data?.attributes?.token_prices;
  if (!prices || typeof prices !== "object") return null;
  const key = Object.keys(prices).find((candidate) => candidate.toLowerCase() === mint.toLowerCase());
  return key ? finiteNumber(prices[key]) : null;
}

function readPool(data) {
  const attrs = data?.data?.data?.attributes;
  if (!attrs) return { reserveUsd: null, name: null, dex: null, volume24hUsd: null };
  return {
    reserveUsd: finiteNumber(attrs.reserve_in_usd),
    name: attrs.name || null,
    dex: data?.data?.data?.relationships?.dex?.data?.id || null,
    volume24hUsd: finiteNumber(attrs.volume_usd?.h24),
  };
}

function readTopHolder(data) {
  const holders = data?.data?.data?.attributes?.holders;
  if (!Array.isArray(holders) || holders.length === 0) return { topHolderPct: null, holders: [] };
  const nonPool = holders.filter((holder) => !holder.is_pool_or_locked);
  const top = (nonPool.length ? nonPool : holders)[0];
  return {
    topHolderPct: finiteNumber(top?.percentage),
    holders: holders.map((holder) => ({
      address: holder.address || null,
      percentage: finiteNumber(holder.percentage),
      isPoolOrLocked: Boolean(holder.is_pool_or_locked),
    })),
  };
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
