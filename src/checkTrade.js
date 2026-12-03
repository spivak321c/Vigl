/**
 * Orchestrates one trade check: pulls onchain price, pool liquidity, holder concentration
 * (Coingecko) and live mint/freeze authority (Solana RPC), computes price impact, then runs
 * the policy. Returns a full decision object with a traceable source for every number.
 */
import { CoingeckoClient } from "./coingecko.js";
import { SolanaReader } from "./solana.js";
import { evaluatePolicy, DEFAULT_POLICY } from "./policy.js";

const NETWORK = "solana";

/**
 * @param {object} trade
 * @param {string} trade.outputMint - SPL mint address of the token being bought
 * @param {string} trade.poolAddress - GeckoTerminal pool address the swap routes through
 * @param {number} trade.outputAmountTokens - quoted output, in tokens (not lamports)
 * @param {number} trade.quotedOutputUsd - quoted output value in USD, as reported by the swap aggregator
 * @param {object} [opts]
 */
export async function checkTrade(trade, opts = {}) {
  const {
    apiKey = process.env.COINGECKO_API_KEY,
    plan = process.env.COINGECKO_PLAN || "demo",
    rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
    fixtures = null, // { coingecko: {...}, solana: {...}, recordedAt }
    policy = DEFAULT_POLICY,
  } = opts;

  const cg = new CoingeckoClient({ apiKey, plan, fixtures: fixtures?.coingecko });
  const sol = new SolanaReader({ rpcUrl, fixtures: fixtures?.solana });

  const { outputMint, poolAddress } = trade;

  const [priceRes, poolRes, holdersRes, mintState] = await Promise.all([
    cg.onchainTokenPrice(NETWORK, outputMint),
    cg.onchainPool(NETWORK, poolAddress),
    cg.onchainTopHolders(NETWORK, outputMint).catch((e) => ({ data: null, error: e.message, endpoint: "n/a" })),
    sol
      .mintAuthorityState(outputMint)
      .catch((e) => ({ mintAuthorityActive: null, freezeAuthorityActive: null, error: e.message, endpoint: "n/a" })),
  ]);

  const fairPrice = extractFairPrice(priceRes.data, outputMint);
  const poolInfo = extractPool(poolRes.data);
  const holderInfo = extractTopHolder(holdersRes.data);

  const fairValueOutputUsd =
    fairPrice != null && trade.outputAmountTokens != null ? fairPrice * trade.outputAmountTokens : null;

  const priceImpactPct =
    fairValueOutputUsd != null && trade.quotedOutputUsd != null
      ? ((trade.quotedOutputUsd - fairValueOutputUsd) / fairValueOutputUsd) * 100
      : null;

  const ctx = {
    priceImpactPct,
    poolLiquidityUsd: poolInfo.reserveUsd,
    topHolderPct: holderInfo.topHolderPct,
    mintAuthorityActive: mintState.mintAuthorityActive,
    freezeAuthorityActive: mintState.freezeAuthorityActive,
    sources: {
      price: {
        provider: "coingecko:/onchain/simple/networks/solana/token_price",
        endpoint: priceRes.endpoint,
        mode: priceRes.mode,
      },
      pool: {
        provider: "coingecko:/onchain/networks/solana/pools/{address}",
        endpoint: poolRes.endpoint,
        mode: poolRes.mode,
      },
      holders: {
        provider: "coingecko:/onchain/networks/solana/tokens/{address}/top_holders",
        endpoint: holdersRes.endpoint,
        mode: holdersRes.mode,
      },
      mintState: {
        provider: "solana-rpc:getAccountInfo(mint)",
        endpoint: mintState.endpoint,
        mode: mintState.mode,
      },
    },
  };

  const decision = evaluatePolicy(ctx, policy);

  return {
    trade,
    fairPrice,
    fairValueOutputUsd,
    pool: poolInfo,
    holder: holderInfo,
    ...decision,
  };
}

function extractFairPrice(data, mint) {
  const prices = data?.data?.attributes?.token_prices;
  if (!prices) return null;
  const key = Object.keys(prices).find((k) => k.toLowerCase() === mint.toLowerCase());
  const raw = key ? prices[key] : undefined;
  return raw != null ? Number(raw) : null;
}

function extractPool(data) {
  const attrs = data?.data?.attributes;
  if (!attrs) return { reserveUsd: null, name: null };
  return {
    reserveUsd: attrs.reserve_in_usd != null ? Number(attrs.reserve_in_usd) : null,
    name: attrs.name || null,
    dex: data?.data?.relationships?.dex?.data?.id || null,
    volume24hUsd: attrs.volume_usd?.h24 != null ? Number(attrs.volume_usd.h24) : null,
  };
}

function extractTopHolder(data) {
  const holders = data?.data?.attributes?.holders;
  if (!Array.isArray(holders) || holders.length === 0) return { topHolderPct: null, holders: [] };
  // Exclude addresses the response already flags as LP / pool / known-locked, so we are
  // measuring real single-wallet concentration risk, not the liquidity pool itself.
  const nonPool = holders.filter((h) => !h.is_pool_or_locked);
  const top = (nonPool.length ? nonPool : holders)[0];
  return {
    topHolderPct: top?.percentage != null ? Number(top.percentage) : null,
    holders,
  };
}
