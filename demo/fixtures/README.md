# Fixtures — read this before you trust a number in here

These two files are **offline demo fixtures**, not live API captures. They are shaped exactly
like the real Coingecko onchain (`/onchain/...`) and GeckoTerminal response schemas documented at
[docs.coingecko.com](https://docs.coingecko.com/reference/onchain-simple-price), so the engine
code path that reads them is identical to the live path — but the numbers inside were written by
hand to exercise Vigil's policy branches (one clean ALLOW, one multi-reason BLOCK), not pulled
from a real API response.

Two consequences:

1. **`safe-trade.json` and `risky-trade.json` use placeholder mint/pool addresses.** The risky
   fixture's token is a fictitious "DEMO" token invented for this repo — it is not a real,
   deployed Solana token, and nothing here is a claim about any real project.
2. **Vigil never uses a fixture unless you pass `--fixtures` explicitly** (see `demo/run-demo.mjs`).
   Without that flag, and without `COINGECKO_API_KEY` set, every call throws instead of
   silently returning fixture data — a silent fallback would be exactly the kind of fabricated
   result the hackathon rules (and good engineering) forbid.

## Getting real fixtures

Once you have a Coingecko Analyst key, run:

```bash
npm run record-fixtures -- <solana-mint-address> <pool-address>
```

`scripts/record-fixtures.mjs` calls the real endpoints and writes a fixture file shaped exactly
like these two, with `recordedAt` set to the real capture time — the same "save a real response,
replay it later" pattern the Coingecko Long Tail Builder Kit itself uses for its recipes.
