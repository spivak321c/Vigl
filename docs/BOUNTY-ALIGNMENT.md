# Bounty and Solana RFS validation

Reviewed on 3 December 2026 against the published Superteam Earn listing and Solana Request for Startups.

## CoinGecko Long Tail: AI Agents with CoinGecko Data

**Chosen prompt:** price check for agent trades — a Solana Agent Kit plugin or MCP tool comparing swap quotes to CoinGecko market prices and warning/blocking on excessive deviation.

Vigil directly targets this prompt. It adds pool liquidity, top-holder concentration and Solana mint/freeze authority checks, so price is not the only safety signal.

| Published judging criterion | Evidence in codebase | Verification still needed |
|---|---|---|
| Useful problem / specific user | Pre-sign risk gate for developers operating autonomous Solana trading agents | Interview or test with actual agent operators |
| CoinGecko data at work | Live token price, pool reserves and top-holder data drive policy decisions | Run with registered Analyst credentials |
| Execution | Dashboard, HTTP API, CLI, MCP interface and deterministic fixtures | Run live check from clean clone |
| Solana integration | SPL mint state read via Solana RPC; devnet transfer demonstration is opt-in | Verify live RPC; demo transfer is not a swap |
| Design and demo | Responsive dashboard, decision trace and risk/safe walkthrough | Capture fresh screenshots and re-record public demo under 3 minutes |
| Submission materials | README, env example, public repository, MIT license | Add live app/demo URL and verify video visibility |

The listing says worldwide participation is subject to Superteam Earn and CoinGecko regional eligibility; existing projects must identify a distinct feature built from 1 December; API keys must not be committed; and CoinGecko attribution is required wherever data is shown. The repository was created on 3 December 2026. Preserve commit history and do not represent fixtures as live captures.

## Solana Request for Startups

**Chosen request:** Security for the agentic age (Robert Chen, OtterSec).

Vigil is a narrow, testable wedge: a market-aware runtime gate for one consequential agent action — proceeding toward a token swap signature. It is aligned with the request's interest in monitoring agent activity and runtime/onchain firewalls. It is not yet a general-purpose firewall, chain-wide monitor, or stolen-fund tracing platform.

## Trust boundaries

- The policy engine is deterministic and explainable; an unavailable mandatory signal blocks.
- CoinGecko and Solana source metadata are returned with each signal.
- Fixtures are accessible only through explicitly named demo routes and labelled illustrative.
- The service binds to loopback by default.
- The decision API does not sign or execute transactions. The calling agent must enforce the verdict.

## Outstanding validation

1. Configure a valid CoinGecko Analyst key and verify all three live GeckoTerminal endpoints.
2. Verify classic SPL Token and Token-2022 account reads on Solana RPC.
3. Add an example agent whose signing path refuses to build a transaction after BLOCK.
4. Run MCP with a real MCP client and capture that interaction.
5. Deploy behind authentication and TLS before network use.
6. Capture 2–4 new dashboard screenshots and record a public demo no longer than three minutes.
7. Confirm listing deadlines and regional eligibility on the live bounty page before submission.
