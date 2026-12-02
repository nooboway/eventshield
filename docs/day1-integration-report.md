# EventShield Day 1 integration report

**December 2, 2026 · Ready for evidence review. Day 2 awaits explicit approval.** Both venues returned live data from WSL. Phoenix registration, opening and reduce-only transactions were built and inspected. The configured RPC accepted simulation requests. All three simulations stopped before program execution. Jupiter rejected the unfunded buy during construction. No wallet was funded, no transaction was signed or broadcast, and no mainnet execution was confirmed.

## Repository and tests

Branch `feat/day1-integration`. Foundation and initial evidence commit `7a4380e`. First report commit `87d800c`. The Next.js foundation includes typed venue adapters, fixed-point domain types, server-side Jupiter reads, RPC fallback, unsigned transaction inspection and simulation, and Wallet Standard connection controls.

The lockfile pins Rise 0.11.1, web3.js 1.98.4, Wallet Standard app 1.1.1, Next.js 16.4.6, React 19.3.1, TypeScript 7.0.2 and Vitest 5.1.2. Jupiter serves REST v1. Type checking and the production build passed on Windows. WSL passed **3 tests in 2 files in 745 ms**. Node emitted `[DEP0040] DeprecationWarning: The `punycode` module is deprecated.` The tests passed and the probe reached its last check.

## Live reads and liquidity

The user's complete WSL capture is `docs/evidence/wsl-local.ndjson`, recorded 10:47:37–10:48:00 UTC. It includes raw HTTP read bodies. The configuration recorded `"jupiterKey":true,"rpcConfigured":true`. Reads succeeded with the key supplied. The probe does not log the selected RPC hostname, so the response alone cannot identify the provider or verify failover. The earlier host and public-RPC captures are preserved alongside it.

| Check | Evidence |
|---|---|
| Phoenix exchange and BTC book | Rise called `/v1/exchange/snapshot`, `/v1/view/exchange/markets` and `/v1/view/orderbook/BTC` at `perp-api.phoenix.trade`. The host returned 115 market entries. In WSL, at slot 476539820, the BTC bid was $59,613 for 0.005 BTC and the ask was $59,623 for 0.0985 BTC. Spread $10. |
| Phoenix trader | `/v1/trader/state/{authority}` returned no positions for the fresh payer. A separate public trader snapshot at slot 476492646 showed an AAPL short of 11 lots entered at $352.45, an AAVE short of 3 lots entered at $97.24, and first-subaccount withdrawable quote collateral of `{"value":58525661,"decimals":6,"ui":"58.525661"}`. Full response in `docs/evidence/public-trader.json`. |
| Jupiter status and discovery | At `api.jup.ag/prediction/v1`, `GET /trading-status` returned `{"trading_active":true}`. Crypto, economics and Forecast event queries succeeded. `GET /positions?ownerPubkey=…` returned an empty position list for the fresh owner. |
| BTC downside | Event `POLY-89502`, market `POLY-701501`, was open. Its YES outcome depends on a Binance BTC/USDT one-minute candle low reaching $55,000 or lower in the specified window ending December 31 at 23:59 ET. WSL returned top YES bid `[50,11497.58]` and NO bid `[49,945.06]`. That implies 11,497.58 contracts bid at 50¢ and 945.06 offered at 51¢ on YES. Earlier, the implied ask had 7,030.51 contracts at the same price. Depth changed substantially between reads. Neither snapshot establishes a fill. |
| Macro and Forecast limitations | Economics market `POLY-3215008` concerns a 25 bp December Fed increase. It has indirect relevance to BTC, and its depth was not measured. The host also discovered a five-minute BTC Forecast DOWN round marked open with `tradable:false`. Its rule compares Chainlink BTC/USD at the endpoints. The guide's 15-minute example is insufficient to infer an individual round's duration or availability. |

## Construction, simulation and settlement

**Phoenix.** The Rise builders produced cross-margin registration, a 0.001 BTC buy IOC and a 0.001 BTC sell IOC with `OrderFlags.ReduceOnly`. Each became an unsigned v0 transaction. For all three, the configured RPC returned `{"err":"AccountNotFound","logs":[],"unitsConsumed":0}`. The unfunded payer is consistent with this pre-execution failure. The error does not identify a specific missing account. Registration rent, program permissions, deposits and trade execution still need account-specific verification. [Rise SDK and examples](https://github.com/Ellipsis-Labs/rise-public/tree/master/ts)

**Jupiter.** The probe requested a $5 USDC YES buy on `POLY-701501`. WSL returned this HTTP 400 response to `POST /orders`:

```json
{"type":"invalid_request_error","message":"Insufficient funds","code":"INSUFFICIENT_FUNDS","request_id":"45281baf-caab-43d1-8edb-7879d310b01e"}
```

The venue returned no unsigned Jupiter transaction. The sell and claim checks lacked an owned position and a resolved claimable position respectively. Neither was submitted. There were zero successful program-level simulations.

| Documented capability | Standard markets | Forecast |
|---|---|---|
| Funding and limits | $5 minimum, USDC or JupUSD. A universal upper limit remains unverified. | Prediction API buys accept 5–250 USDC. Forecast sells have a 0.01-token minimum. Direct Swap API limits differ. |
| Execution | Wallet signs an API-built transaction. Keeper fills may arrive later or partially. Poll order status and reconcile actual microcontracts. | The market ID selects UP or DOWN. Use `isYes:true` and preserve the prepared transaction and execution context. The outcome-token swap executes atomically within that venue. |
| Exit and payout | `DELETE /positions/{positionPubkey}` builds a sale. Eligible resolved winners can claim $1 per winning contract through `POST /positions/{positionPubkey}/claim`. | Sell during a tradable round. Winning exposure settles automatically. |

Jupiter documents IP restrictions for the US and South Korea. Server reachability establishes neither user eligibility nor deployment-region availability. Frankfurt is configured but a deployed Frankfurt probe remains outstanding. [Jupiter overview](https://developers.jup.ag/docs/prediction) · [Trading lifecycle](https://developers.jup.ag/docs/prediction/trading-lifecycle) · [Forecast](https://developers.jup.ag/docs/prediction/forecast)

## Cross-venue execution and recovery

Standard keeper settlement prevents a guarantee of simultaneous economic fills. No composed Forecast–Phoenix transaction was demonstrated. Batch signing supplies separate signatures.

For **Open Protected Position**, refresh both quotes and depth, construct the hedge, obtain authorization, confirm its transaction and reconcile actual contracts and fees. Recalculate perp size and margin, obtain separate authorization, then execute and reconcile the perp. On a partial hedge, wait for the outstanding order to become terminal before offering a resized second leg. If that leg fails or the user declines it, show the remaining hedge and its current exit quote. Any unwind needs separate authorization.

For **Protect Existing Position**, reread perp lots before authorization and after the hedge fill. Refresh stale quotes. On expiry or timeout, check signature, venue order and position state before retrying. Stop on insufficient collateral or an unexplained position change. A later prediction payout cannot provide immediate perp margin or prevent liquidation.

## Day 4 funding and remaining checks

At the WSL ask, 0.001 BTC represented $59.623 notional. Assuming eligibility for the observed 40× first tier, indicative initial margin is $1.490575. Adding Jupiter's $5 minimum yields **about $6.49 before fees, slippage, rent and SOL**. This is a lower-bound estimate. The all-in minimum and feasibility under $10 remain unverified. Obtain account-specific rent, margin and fee estimates before requesting Day 4 authorization.

Remaining checks are a successful unsigned Jupiter build and sell/claim inspection using existing eligible public fixtures, successful program-level simulation, Phantom then Solflare connectivity, RPC provider attribution and failover, and deployed regional availability and eligibility. No Day 1 funding is needed for the evidence already collected.

## Reproduction

The recorded setup and Windows verification commands are in `docs/day1-commands.md`. The WSL checkout ran:

```bash
cd ~/eventshield-day1
npm test
node --env-file=.env.local --import tsx scripts/day1-probe.ts > probe-local.ndjson
```

The probe writes its evidence to the redirected file. Node warnings remain visible in the terminal. The earlier sandbox registry lookup failed with `getaddrinfo ENOTFOUND registry.npmjs.org`; approved access succeeded. An exploratory `GET /v1/exchange` returned 404 before the installed SDK identified the snapshot route. A Windows prerender initially failed with `EPERM: operation not permitted, mkdir`; the approved production build passed. These were environment and endpoint-selection issues.

