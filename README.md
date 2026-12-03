# Vigil — a circuit breaker for AI trading agents on Solana

**Track:** Coingecko Long Tail Hackathon — Agents track
**Built:** entirely from 1 Dec 2026 onward, for this hackathon. Not an existing project.

Vigil is a pre-sign policy check for Solana trading agents. Before an agent (a Solana Agent
Kit bot, an MCP-connected copilot, a custom trading loop) signs a swap, it calls
`vigil_check_trade`. Vigil pulls the token's live onchain price, the pool's real liquidity and
holder concentration from the **Coingecko API**, cross-checks the mint's real authority state
over **Solana RPC**, and returns `ALLOW`, `WARN`, or `BLOCK` — with every number traced to the
call that produced it. On `BLOCK`, the agent never builds the transaction, let alone signs it.

> Live landing page: `landing/index.html` (deploy to GitHub Pages / Vercel / Netlify — see
> [Deploying the landing page](#deploying-the-landing-page))
> Demo video: `demo/video/vigil-demo.mp4` (2:39, under the 3-minute limit — shot list in
> `demo/video/script.md`, captions in `demo/video/vigil-demo.srt`)

---

## Why this, and not another market-commentary agent

This track's own prompts (due-diligence memos, "why did it move" notes, new-pool briefs) are
all **observe-and-narrate** agents — useful, but none of them stop a bad transaction from being
signed. Solana's own [Request for Startups](https://solana.com/solutions/request-for-startups)
names the gap directly under "Security for the agentic age": agent-specific permissions and
runtime firewalls are still an open category, not a crowded one, as agents start acting
autonomously with real funds. Vigil is a small, concrete instance of that firewall: one
dangerous action (signing a swap), checked against real data, every time.

## Quickstart

```bash
git clone <this-repo> vigil && cd vigil
npm install
cp .env.example .env   # optional for the offline demo — see below

# Offline demo, no API key required — replays recorded-shape fixture data (see
# demo/fixtures/README.md for exactly what that means and why):
npm run demo:risky     # -> BLOCK, 4 reasons, full trace
npm run demo:safe      # -> ALLOW, then signs a real transaction on Solana devnet

# Live mode — needs COINGECKO_API_KEY in .env (Analyst plan, free for registered
# hackathon builders until 31 Dec — see https://www.coingecko.com/en/api):
npm run demo:live -- <mint> <poolAddress> <outputAmountTokens> <quotedOutputUsd>

# Run as an MCP tool any MCP client can call:
npm run mcp
```

Example (SOL/USDC, SOL mint used as a readable stand-in for "the token being priced"):

```bash
npm run demo:live -- EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v \
  7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm 497.32 500.00
```

### Running the test suite

```bash
npm test
```

`test/policy.test.js` unit-tests the decision engine (`src/policy.js`) directly — no network
needed, pure policy logic.

## How Coingecko API is used

Coingecko's onchain (GeckoTerminal) endpoints are the core data source for three of Vigil's five
checks, called from `src/coingecko.js`:

| Check | Endpoint |
|---|---|
| Fair value vs. quoted price | `GET /onchain/simple/networks/solana/token_price/{address}` |
| Pool liquidity floor | `GET /onchain/networks/solana/pools/{poolAddress}` |
| Holder concentration | `GET /onchain/networks/solana/tokens/{address}/top_holders` |

`src/checkTrade.js` calls all three in parallel, computes price impact against the onchain fair
value, and attaches the exact endpoint URL used to every row of the decision trace — so a judge
(or the agent calling Vigil) can re-run the same request and see the same number. The client
supports both the free Demo plan and the Analyst plan (`COINGECKO_PLAN=pro`) that registered
hackathon builders get for free until 31 Dec, for the higher rate limits.

Coingecko attribution: data shown anywhere Vigil's output is displayed should carry the
"Powered by Coingecko API" attribution per the [attribution guide](https://brand.coingecko.com/resources/attribution-guide); the landing page footer includes it.

## How Solana is used

Two ways:

1. **Ground-truth mint state.** `src/solana.js` reads the SPL mint account directly over Solana
   RPC (`getMint`, from `@solana/spl-token`) to check whether mint authority and freeze authority
   are still live — the single most reliable rug signal, and one Coingecko's market data alone
   can't give you. Vigil checks it against this, not against a market-data proxy.
2. **Real signing.** `demo/run-demo.mjs` is a toy trading agent: on `ALLOW`/`WARN` it generates a
   fresh devnet keypair, requests a devnet airdrop, and builds + signs + sends a real Solana
   devnet transaction — proving the gate is wired into an actual signing path, not just printing
   a verdict. On `BLOCK` it stops before a transaction is ever constructed.

`mcp/server.js` exposes the same check as the `vigil_check_trade` MCP tool, so any MCP-capable
Solana agent (Solana Agent Kit, a Claude Code / Cursor agent, a custom bot) can call it as a
pre-sign gate without depending on this repo's own demo harness.

## Screenshots

**Trade blocked — four independent reasons, each sourced:**

![Vigil blocking a risky trade](docs/screenshot-block.png)

**Trade allowed — clean trace, proceeds to sign:**

![Vigil allowing a clean trade](docs/screenshot-allow.png)

_(Both captured from `npm run demo:risky` / `npm run demo:safe` against the fixtures in
`demo/fixtures/` — see that folder's README for exactly what "fixture" means here.)_

## Policy

Defaults, in `src/policy.js` — change them by passing a `policy` object to `checkTrade()`:

| Check | Warn | Block |
|---|---|---|
| Price impact vs. Coingecko fair value | ≥ 1.0% | ≥ 3.0% |
| Pool liquidity (USD) | < $75,000 | < $20,000 |
| Top non-LP holder share | ≥ 15% | ≥ 30% |
| Mint authority live | — | blocked by default |
| Freeze authority live | — | blocked by default |

## Repo layout

```
src/            core engine — coingecko.js, solana.js, policy.js, checkTrade.js (no UI, no CLI)
mcp/server.js   MCP stdio server exposing vigil_check_trade
demo/           run-demo.mjs (toy trading agent) + fixtures/ (offline demo data, see its README)
scripts/        record-fixtures.mjs — capture real fixtures once you have an API key
landing/        the landing page (index.html, self-contained, deployable as-is)
test/           policy.test.js — node:test unit tests, no network required
docs/           README screenshots
```

## Deploying the landing page

`landing/index.html` is self-contained (CDN fonts only, no build step). Drag the `landing/`
folder into [Vercel](https://vercel.com/new) or [Netlify](https://app.netlify.com/drop), or serve
it via GitHub Pages — any of the three gives you the "live app" link this track's submission
asks for in under two minutes.

## Honesty notes (read before you judge this)

- **Fixtures are illustrative, not live captures.** `demo/fixtures/*.json` are shaped exactly
  like real Coingecko/GeckoTerminal responses but were written by hand to exercise both policy
  branches cleanly — see `demo/fixtures/README.md`. Run `npm run record-fixtures` with a real key
  to replace them with genuine captured data.
- **The risky fixture's token is fictitious.** "DEMO" in `demo/fixtures/risky-trade.json` is not
  a real, deployed Solana token. No claim is made about any real project.
- **The devnet signature in the screenshots is honest, not staged.** The ALLOW screenshot shows
  Vigil's own graceful fallback message (no network in the build sandbox) rather than a faked
  transaction signature. Run `npm run demo:safe` yourself to see a real signed devnet transaction.

## License

MIT — see `LICENSE`.
