# Ovact

Ovact is for people who want to understand an options strategy before they ever put money behind one. Options are hard to judge from a single return figure: the strike, the premium, the expiry and the price path all pull in different directions. Ovact runs a rule-based Protective Put agent over real Chainlink prices on Robinhood Chain and writes down every step it takes, with the rule that fired, the inputs it used and what it cost, next to the same capital simply held.

Options strategies you can test and understand. Rule-based agents, clear decision logs.

## Read this before anything else

This repository is the working code behind https://ovact.xyz.

- **Paper only.** Every run uses virtual capital. There is no options venue, no order, no deposit and no real money anywhere in this code. Real-money execution is planned for a later stage, only after a venue integration exists and has been tested.
- **What runs today.** `/run` evaluates a Protective Put agent (eight rules: entry, calm gate, strike, premium model, budget breaker, expiry, roll, end of run) over past prices and shows the full decision log, a daily chart and totals next to holding alone. The same engine answers `GET /api/run`. It is deterministic code; no language model decides anything.
- **Live data.** Prices are Chainlink rounds read on Robinhood Chain (ETH/USD and the NVDA, TSLA, AAPL, SPY and QQQ stock-token feeds). Older rounds ship as a snapshot that anyone can re-read with `getRoundData`; newer rounds are read live.
- **Premiums are modelled.** Black-Scholes with the volatility, rate, strike and days printed next to each cost. They are not quotes, and simulated results are not future results.
- **Contract.** `OvactPaperBook` records forward tests: a run is committed before expiry, the contract reads the entry price itself, and anyone settles it after expiry from the feed round that was current then. It holds no funds. It is **deployed on Robinhood Chain** at `0x370381d9829fc31f246b27a9eb77900604c11f4d` (verified source on Blockscout; `npm run verify-deployment` prints MATCH against this repository). Nothing here claims that a strategy will protect real money, and $OVACT has no promised value.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/run`, `/forward`, `/method`, `/token`) and API routes (`/api/run`, `/api/history`, `/api/latest`, `/api/book`, `/api/proof`, `/api/chain`, `/api/rpc`). |
| `src/components/` | Interface components: the run form and log, forward tests, wallet dialog, layout and motion. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed contract address), `feeds.ts` and `markets.generated.ts` (the proven Chainlink feeds). |
| `src/lib/engine/` | The agent's rules, Black-Scholes, daily checkpoints and realised volatility, with tests on real ETH rounds. |
| `src/lib/` | Chain reads, the hardened RPC relay and rate limits. |
| `src/data/rounds/` | Chainlink round snapshots per market (re-readable on chain). |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`). |
| `scripts/` | `verify-deployment`, the contract artifact builder, the market resolver and the round snapshot. |
| `public/` | Brand images and wallet logos. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test --no-match-contract Fork
forge test --match-contract Fork --fork-url https://rpc.mainnet.chain.robinhood.com --evm-version cancun
```

### What was checked for this snapshot

2026-11-28 (UTC), Node.js 25.8.2, forge 1.5.1: typecheck exit 0; `npm test` 35 pass / 0 fail (engine on real ETH rounds, Black-Scholes reference values, relay, rate limit, deployment checker); `next build` 22 routes (21 after the local deploy page was removed); `forge test --no-match-contract Fork` 23 passed (20 unit and fuzz tests, 1,024 runs per fuzz test, plus 3 invariants); fork tests 3 passed against the six real feeds; browser tests on a local fork of Robinhood Chain (chain id 4663) with injected test wallets: commit, refusal shown before signing, notebook, settle by a second wallet. The browser tests are not part of this repository. After the mainnet deployment of `OvactPaperBook` on 2026-11-28: the creation receipt has status 1 and contract address `0x370381d9829fc31f246b27a9eb77900604c11f4d`; `npm run verify-deployment` printed MATCH (chain id 4663, runtime byte for byte, the six feeds, creation input with the expected constructor arguments); Blockscout reports the source as verified (standard JSON input); typecheck exit 0 and `npm test` 36 pass / 0 fail (one new test for the live runtime comparison in `/api/proof`) were re-run on this snapshot. Foundry and browser tests were not re-run after the deployment.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:6960. Runs, the decision log, the model and the feed table work with no configuration. The wallet dialog shows WalletConnect as "Not configured on this site yet" until `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (a 32-character project id) is set. Forward tests read the deployed `OvactPaperBook` set in `src/config/contracts.ts`.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| OvactPaperBook (+ internal library OvactPayoffMath) | [`0x370381d9829fc31f246b27a9eb77900604c11f4d`](https://robinhoodchain.blockscout.com/address/0x370381d9829fc31f246b27a9eb77900604c11f4d?tab=contract) | deployed in block 124873713, tx [`0xcb6432c3…a478d0`](https://robinhoodchain.blockscout.com/tx/0xcb6432c34a6d835231c8e4d9e450c04fe6af3974501ae27f239df422cba478d0), source verified |

`OvactPaperBook` stores paper Protective Put runs: feed, entry round and price (read by the contract), strike, modelled premium with the volatility and rate behind it, tenor and virtual capital. After expiry anyone settles a run with the round that was current at expiry; the contract checks that round against the next one. Results (held alone, held with the put, what the put paid) are added to running tallies per author, per notebook and for the whole book. Runs cannot be edited or cancelled. `checkCommit` and `checkSettle` return reason bits so a refusal is shown before a wallet opens. The feed list is fixed in the constructor. No owner, no admin, no fee, no upgrade, nothing payable, and it holds no funds.

## Verify a deployment

```
npm run verify-deployment -- --book <address> --book-tx <creation tx>
```

For the live book:

```
npm run verify-deployment -- --book 0x370381d9829fc31f246b27a9eb77900604c11f4d --book-tx 0xcb6432c34a6d835231c8e4d9e450c04fe6af3974501ae27f239df422cba478d0
```

The script compares the bytecode on Robinhood Chain with the build in this repository, checks the creation transaction carries exactly the expected feed list, and prints MATCH or the first difference. Set `VERIFY_RPC_URL` to use another RPC.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- Robinhood Chain RPC (official endpoint, public fallbacks): Chainlink rounds, the head block, gas price, the contract. Reads from the browser go through the site's relay, which only allows known targets and plain reads, with per-network budgets.
- Chainlink feeds on Robinhood Chain: ETH/USD and five stock-token feeds. Stock feeds follow US market hours and stand still at weekends; runs on stock markets check weekdays only.
- Latest prices are cached for 15 seconds, round history top-ups for 60 seconds; a failed read is never cached and a number that could not be read shows "—" or "not read".
- Not modelled: venue fees, spreads, early exercise, dividends, volatility smiles, liquidity. No historical option quotes exist on Robinhood Chain.

## Token

$OVACT is the community token of Ovact on Robinhood Chain. Contract address: `0x163123cb80ed0f7726c37284cfdf743d7f611a79` (launched on Pons, https://ovact.xyz/token). It has no promised value. Planned token features (longer history, many scenarios at once, more agent capacity) are concepts and not built; everything above works without the token.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`). No variable is required.
2. Optional environment variables:

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Private Robinhood Chain RPC for server reads | `https://…` |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Public RPC override for the browser | `https://…` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared rate-limit store | `https://…`, token string |
| `STORE_KEY_PREFIX` | Key prefix in that store | text, default `ovact:` |

3. After the deploy, check `/` (200), `/api/chain` (JSON with a block number) and `/api/proof`.
4. Contract (optional; the site can read the existing book): deploy the `OvactPaperBook` creation code from `src/lib/contracts/artifacts.json` with the constructor arguments `(feeds, maxAges)` from `src/config/feeds.ts` (for example with Foundry). Put the address, block and transaction into `src/config/contracts.ts`, then run `npm run verify-deployment`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the API routes, the RPC relay and transaction building are in scope; wallets, RPC providers, explorers, Chainlink and launchpads are not. There is no bug bounty. If the Security tab does not offer a private report, open an issue titled 'security contact' without details and we will reply with a private channel.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The self-hosted fonts Manrope and JetBrains Mono are under the SIL Open Font License (`src/fonts/OFL-*.txt`). Wallet logos belong to their projects and are used only to identify the wallet. The Ovact name, logo and artwork belong to the project and are not licensed for reuse as a brand. Ovact is not affiliated with Robinhood or Chainlink.
