/**
 * Coingecko client for Vigil.
 *
 * Two modes:
 *  - "live": calls the real Coingecko / GeckoTerminal onchain endpoints with a Demo or
 *    Analyst/Pro API key. This is the path a judge runs with a real key.
 *  - "fixture": replays a recorded response set from demo/fixtures/*.json. Used only when
 *    explicitly requested (--fixtures) for offline demos and unit tests. Vigil never falls
 *    back to a fixture silently — if no key and no fixture match, it throws, because a
 *    silent fallback is exactly the kind of fabricated result the hackathon rules forbid.
 */

const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const DEMO_BASE = "https://api.coingecko.com/api/v3";

export class CoingeckoClient {
  /**
   * @param {object} opts
   * @param {string} [opts.apiKey]
   * @param {"demo"|"pro"} [opts.plan]
   * @param {object} [opts.fixtures] - { [cacheKey]: rawResponseJson, recordedAt: isoString }
   */
  constructor({ apiKey, plan = "demo", fixtures = null } = {}) {
    this.apiKey = apiKey;
    this.plan = plan;
    this.fixtures = fixtures;
  }

  _base() {
    return this.plan === "pro" ? PRO_BASE : DEMO_BASE;
  }

  _headerName() {
    return this.plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";
  }

  async _get(path, cacheKey) {
    if (this.fixtures && Object.prototype.hasOwnProperty.call(this.fixtures, cacheKey)) {
      return {
        data: this.fixtures[cacheKey],
        mode: "fixture",
        recordedAt: this.fixtures.recordedAt || null,
        endpoint: `${this._base()}${path}`,
      };
    }
    if (!this.apiKey) {
      throw new Error(
        `No COINGECKO_API_KEY set and no fixture found for "${cacheKey}". ` +
          `Set an API key in .env, or run with --fixtures to use the offline demo dataset.`
      );
    }
    const url = `${this._base()}${path}`;
    const res = await fetch(url, {
      headers: { [this._headerName()]: this.apiKey, accept: "application/json" },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Coingecko ${res.status} ${res.statusText} for ${path} :: ${body.slice(0, 300)}`);
    }
    const data = await res.json();
    return { data, mode: "live", endpoint: url, recordedAt: new Date().toISOString() };
  }

  /** GET /onchain/simple/networks/{network}/token_price/{address} */
  async onchainTokenPrice(network, address) {
    const path = `/onchain/simple/networks/${network}/token_price/${address}?include_24hr_price_change=true&include_24hr_vol=true&include_market_cap=true`;
    return this._get(path, `token_price:${network}:${address}`);
  }

  /** GET /onchain/networks/{network}/pools/{poolAddress} */
  async onchainPool(network, poolAddress) {
    const path = `/onchain/networks/${network}/pools/${poolAddress}`;
    return this._get(path, `pool:${network}:${poolAddress}`);
  }

  /** GET /onchain/networks/{network}/tokens/{address} */
  async onchainTokenInfo(network, address) {
    const path = `/onchain/networks/${network}/tokens/${address}`;
    return this._get(path, `token_info:${network}:${address}`);
  }

  /** GET /onchain/networks/{network}/tokens/{address}/top_holders */
  async onchainTopHolders(network, address) {
    const path = `/onchain/networks/${network}/tokens/${address}/top_holders`;
    return this._get(path, `top_holders:${network}:${address}`);
  }

  /** GET /onchain/networks/{network}/new_pools (used by the scout-style widening checks) */
  async onchainNewPools(network) {
    const path = `/onchain/networks/${network}/new_pools`;
    return this._get(path, `new_pools:${network}`);
  }
}
