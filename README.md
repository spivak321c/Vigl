# Vigil — the pre-sign security control plane for Solana agents

Vigil evaluates a proposed Solana swap before the calling agent constructs or signs a transaction. It combines CoinGecko onchain market data with mint-account authority state read directly from Solana RPC, then returns an explainable **ALLOW**, **WARN**, or **BLOCK** decision with a source attached to every signal.

**Product wedge:** transaction security for teams building autonomous Solana trading agents.  
**CoinGecko Long Tail track:** the bounty's suggested "price check for agent trades" idea.  
**Solana Request for Startups:** "Security for the agentic age" — transaction monitoring and runtime firewalls for agent-driven activity.

> Vigil is a read-only decision service. The calling agent must enforce the verdict. Vigil does not custody funds, hold signing keys, build swaps, or guarantee that a trade is safe.

## What changed for the December 2026 hackathon

The repository was created on 3 December 2026 for this build. The new product surface is a local operator dashboard and control plane, separate from the original CLI/MCP proof of concept:

- Responsive dashboard for trade quote input, policy verdict and five-signal evidence trace.
- Decision log for the active browser session, with sample and live modes clearly distinguished.
- Policy controls for price divergence, liquidity, holder concentration, and mint/freeze authority.
- Local HTTP API for agent integrations, alongside MCP.
- Independent upstream collection and fail-closed evaluation: a missing or malformed required signal is visible and blocks the trade.
- Request validation, bounded JSON bodies, security headers, static path traversal protection, and loopback-only server binding by default.

The sample scenarios are illustrative. The "safe" sample proves the deterministic policy path only; it does not claim that a real token or trade is safe.

## Quickstart

Requirements: Node.js 18.17+ and npm.

~~~bash
git clone https://github.com/spivak321c/vigil.git
cd vigil
npm install
cp .env.example .env
npm start
~~~

Open http://127.0.0.1:4173.

For live checks, set a CoinGecko API key in .env:

~~~dotenv
COINGECKO_API_KEY=your_key_here
COINGECKO_PLAN=demo
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
~~~

The dashboard demo buttons work offline and make no external API calls. A live check without a CoinGecko key or reachable data source returns **BLOCK** with explicit unavailable-source evidence. Vigil never silently substitutes sample data for live data.

## Tests and demos

~~~bash
npm test
npm run demo:risky
npm run demo:safe
~~~

The risky fixture should return BLOCK. The safe fixture should return ALLOW. These are policy fixtures, not current market recommendations and not proof that the sample quote is executable.

The optional devnet transfer in the CLI demo is disabled by default. Set DEMO_DEVNET_SIGN=1 only when you intentionally want the demo harness to send a tiny devnet system transfer. That transfer is not a swap and is not a production signing integration.

## How CoinGecko API is used

CoinGecko's GeckoTerminal onchain endpoints are core decision inputs:

| Signal | Endpoint family | Policy use |
|---|---|---|
| Token price | /onchain/simple/networks/solana/token_price/{address} | Compare quote value with onchain fair value |
| Pool reserves | /onchain/networks/solana/pools/{poolAddress} | Warn/block when routed pool liquidity is thin |
| Top holders | /onchain/networks/solana/tokens/{address}/top_holders | Measure largest non-pool holder share |

Every resulting trace row includes the provider, endpoint, mode (live, fixture, or error) and source error when present. Data displayed in Vigil is attributed to the **CoinGecko API**. See the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide).

The fixtures in demo/fixtures/ are hand-authored response-shaped examples. They are not API captures. Never cite them as a live market signal.

## How Solana is used

Vigil reads the SPL mint account over Solana RPC using getMint, including the Token-2022 program fallback, to inspect live mint and freeze authorities. This is direct Solana onchain state, independent of CoinGecko market data.

The caller's transaction signer remains outside Vigil. The exported withTradeGate helper provides a guard that calls the execution callback only after ALLOW. WARN is denied unless the caller explicitly sets allowWarn after its own review/approval step:

~~~js
import { withTradeGate } from "./src/index.js";

const result = await withTradeGate(trade, async ({ trade, decision }) => {
  return buildAndSignSwap(trade);
}, { allowWarn: false });

if (!result.executed) {
  console.log("Trade did not reach the signing path:", result.decision.verdict);
}
~~~

Integration contract:

1. Obtain a proposed swap quote from your execution/aggregator layer.
2. Call Vigil with the output mint, routed pool, token amount and quoted USD value.
3. On **BLOCK**, do not build or sign the transaction.
4. On **WARN**, the gate stops execution by default. An integration may pass allowWarn only after its explicit review/approval flow.
5. On **ALLOW**, your own transaction builder and signer may proceed under their own controls.

The CLI's optional devnet demonstration sends a native SOL transfer only. It does not execute a swap.

## Dashboard and HTTP API

The server binds to 127.0.0.1 by default.

| Route | Method | Purpose |
|---|---|---|
| /api/health | GET | Service and non-secret configuration status |
| /api/policy | GET | Current in-memory policy |
| /api/policy | PUT | Update policy for this process |
| /api/check | POST | Run a live trade assessment |
| /api/demo/safe | POST | Run offline safe fixture |
| /api/demo/risky | POST | Run offline risky fixture |

Example:

~~~bash
curl -s http://127.0.0.1:4173/api/check \
  -H 'content-type: application/json' \
  -d '{
    "outputMint":"EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "poolAddress":"7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm",
    "outputAmountTokens":497.32,
    "quotedOutputUsd":500
  }'
~~~

The API returns HTTP 200 for a completed policy evaluation even when the verdict is BLOCK. Invalid request shape returns a 4xx error.

**Policy persistence:** dashboard edits live in memory for the current server process only and reset when it restarts. There is no user/authentication system or durable multi-tenant policy store in this MVP.

## MCP integration

Run:

~~~bash
npm run mcp
~~~

Add a stdio server entry to your MCP client configuration:

~~~json
{
  "mcpServers": {
    "vigil": {
      "command": "node",
      "args": ["/absolute/path/to/vigil/mcp/server.js"]
    }
  }
}
~~~

The vigil_check_trade tool returns the policy verdict and trace. A policy BLOCK is a successful assessment result, not an MCP transport failure. The calling agent must stop its execution path when the result verdict is BLOCK.

## Default policy

| Signal | Warn | Block |
|---|---:|---:|
| Quote deviation from CoinGecko onchain price | ≥ 1% | ≥ 3% |
| Pool liquidity | < $75,000 | < $20,000 |
| Largest non-pool holder share | ≥ 15% | ≥ 30% |
| Mint authority active | — | Yes |
| Freeze authority active | — | Yes |

**All five signals are required.** Missing price, pool, holder or mint state cannot be interpreted as safe. The policy engine returns an explicit BLOCK row with an unavailable value and a reason.

## Solana Request for Startups alignment

Vigil is a narrow first product for the Solana request **Security for the agentic age** (proposed by Robert Chen of OtterSec): a runtime transaction firewall for autonomous agents. It starts with one high-risk action — allowing a trading agent to proceed toward a swap signature — and adds market-aware evidence to the policy decision. It is intentionally narrower than a general-purpose wallet firewall or chain-wide threat-monitoring product.

## Bounty readiness checklist

The Superteam/CoinGecko listing asks for a working build, CoinGecko data as a core product input, meaningful Solana usage, a public repository, reproducible setup instructions, env example, screenshots, a public demo video of up to three minutes, and CoinGecko attribution wherever data is shown.

| Requirement | Current state in this repository |
|---|---|
| CoinGecko data drives decisions | Implemented in live check path; live credentials required to verify |
| Solana integration | Implemented via mainnet RPC mint account reads |
| Working UI | Local dashboard and HTTP API implemented; run locally to verify |
| MCP agent integration | Implemented; test with a real MCP client |
| No committed API keys | .env is ignored; .env.example contains placeholders |
| Setup and usage README | Included |
| CoinGecko attribution | Dashboard and README included |
| 2–4 fresh dashboard screenshots | Still needs capture from a running dashboard |
| Public, viewable demo video ≤3 minutes | Existing repo has a demo video; re-record/verify against the new UI |
| Live end-to-end test with registered Analyst key | Still required before submission |

Do not submit until live API, real Solana RPC, MCP enforcement in a sample agent, screenshots and a fresh public demo have been verified. The bounty listing says complimentary Analyst access requests close **12 December 2026, 23:59 UTC** and submission closes **15 December 2026, 23:59 UTC**. Confirm the live listing before relying on those dates.

## Production gaps

This MVP is not production-ready. Before serving multiple agents or external users, add authentication and scoped API credentials, durable append-only audit storage, replay protection, rate limiting, upstream timeouts/retries with freshness bounds, monitoring/alerting, policy versioning and approvals, and an execution adapter that the caller cannot bypass. An agent can ignore a read-only policy service; enforcement is real only when the agent's signing path is architecturally gated.

## License

MIT.
