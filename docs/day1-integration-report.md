# EventShield Day 1 integration report

**Decision: hold Day 2 for review.** On December 2, 2026, both venues returned live data. Phoenix produced inspectable unsigned transactions. Jupiter rejected the unfunded buy before returning transaction bytes. No transaction was signed or broadcast. No funds were moved.

## Repository and verification

The local branch is `feat/day1-integration`. Foundation and evidence commit: `7a4380e`. The repository has no configured remote. It contains a Next.js read-only Jupiter Route Handler, typed venue adapters, domain interfaces, configurable RPC reads and simulation, Wallet Standard connection controls, and a standalone TypeScript probe. Only wallet connectivity has a UI. The risk engine is deferred.

Node 24.15.0 and npm 11.12.1 ran the checks. The lockfile pins Rise 0.11.1, Next.js 16.4.6, React 19.3.1, TypeScript 7.0.2, Vitest 5.1.2, Wallet Standard app 1.1.1 and web3.js 1.98.4. Jupiter REST v1 is an unpinned remote API. Type checking passed. Three isolated tests passed in two files. The production build passed. Neither a Phantom nor a Solflare browser connection was observed. Test Phantom first, then Solflare, with `npm run dev`.

## Live evidence

The complete read responses, timestamps, unsigned instructions, transaction bytes and simulation results are in `docs/evidence/host.ndjson` and `docs/evidence/public-rpc.ndjson`. The second run explicitly supplied Solana’s public RPC through the fallback setting for diagnostics. Helius and the intended sponsor remain untested. Neither run used a Jupiter key.

| Check | Observed result |
|---|---|
| Phoenix exchange | `GET /v1/exchange/snapshot` and `GET /v1/view/exchange/markets` succeeded at `https://perp-api.phoenix.trade`. The market list contained 115 entries. BTC was active, asset ID 1, with four base-lot decimals. |
| Phoenix BTC depth | At slot 476491797, `GET /v1/view/orderbook/BTC` returned best bid $60,122 for 0.005 BTC and best ask $60,132 for 0.0978 BTC. Spread $10. |
| Phoenix trader | The new payer had no positions. Separately, the signer of an observed public BTC fill had an AAPL short of 11 base lots at $352.45 and an AAVE short of 3 lots at $97.24. At slot 476492646 its first subaccount reported withdrawable quote collateral `{"value":58525661,"decimals":6,"ui":"58.525661"}`. See `public-fill.json` and `public-trader.json`. Withdrawable collateral and initial margin are distinct fields. |
| Jupiter availability | At `https://api.jup.ag/prediction/v1`, `GET /trading-status` returned `{"trading_active":true}`. Crypto and economics discovery, Forecast discovery, orderbook and owner-position reads succeeded. The unfunded owner returned `"data":[]` and zero active positions. |
| BTC downside candidate | Event `POLY-89502`, market `POLY-701501`, pays YES if a Binance BTC/USDT one-minute candle low touches $55,000 or lower during the market window ending December 31, 2026 at 23:59 ET. The book returned YES bid `[50,97]` and NO bid `[49,7030.51]`: 97 contracts bid at 50¢ and an implied YES ask of 51¢ for 7,030.51 contracts. The one-cent spread and displayed size are observations. No executable fill was obtained. Binance spot and the Phoenix perp can diverge. |
| Macro candidate | `POLY-3215008` resolves on a 25 bp increase in the upper bound of the Fed target range at the December meeting, subject to its rounding and fallback rules. It is an indirect BTC risk proxy. Only discovery was tested for this market. Its executable depth remains unknown. |
| Forecast | Discovery returned a BTC **five-minute** round tagged `5m`. Its DOWN market had `status:"open"` and `tradable:false`. Its rule compares Chainlink BTC/USD at the two endpoints. The official guide illustrates 15-minute rounds. Read the actual round duration, rules and tradability before quoting. |

## Order construction, settlement and simulation

Phoenix registration, BTC buy IOC and BTC sell IOC with `OrderFlags.ReduceOnly` each produced an instruction and a serialized unsigned v0 transaction. The size was 0.001 BTC. The reduction is a builder check for a long position. Solana RPC returned `{"err":"AccountNotFound","logs":[],"unitsConsumed":0}` for all three simulations. This is consistent with the fresh, unfunded fee payer and occurred before program execution. It leaves program-level validity, account registration, permissions, collateral sufficiency and actual fills unverified. The SDK exposes cross-margin registration and deposit builders. Use live subaccount capabilities and initial margin before attempting a trade. [Rise source and examples](https://github.com/Ellipsis-Labs/rise-public/tree/master/ts)

The standard market buy used `POST /orders`, YES, USDC and `depositAmount:"5000000"`. The actual response was HTTP 400:

```json
{"type":"invalid_request_error","message":"Insufficient funds","code":"INSUFFICIENT_FUNDS","request_id":"e99029e6-9ecb-4bfd-8a0b-aa9bb063791e"}
```

Jupiter returned no transaction to inspect or simulate. An existing public address with adequate collateral can be supplied for unsigned verification without funding a wallet. Sell and claim construction require applicable positions. The probe accepts their public keys separately. Successful Jupiter construction, successful RPC simulation and confirmed mainnet execution each have zero observed examples in this run.

| Documented behavior | Standard Jupiter markets | Jupiter Forecast |
|---|---|---|
| Order size and funding | $5 minimum, USDC or JupUSD. No universal upper limit verified. Fees and depth depend on the order. | Prediction API buy range 5–250 USDC. Direct Swap API has different limits. Forecast sells require at least 0.01 token. |
| Transaction | Build unsigned, wallet signs, then submit using the supported execution path. Standard keeper fills can be partial or delayed. | USDC-to-outcome-token atomic swap. On the Prediction path preserve the build’s transaction and execution context. The UP/DOWN market ID selects the side with `isYes:true`. |
| Exit | Sell with `DELETE /positions/{positionPubkey}`. After resolution, eligible winning positions can use `POST /positions/{positionPubkey}/claim`. Winning contracts pay $1. | Sell during a tradable round. Winning exposure settles automatically. No user claim step. |

The server supports the documented `x-api-key` header. Keyed access remains unverified. Jupiter documents keyless exploration and IP restrictions for the US and South Korea. A successful request establishes reachability from this host only. Frankfurt is configured in `vercel.json`; deployed Frankfurt reachability, user eligibility and Phoenix jurisdictional terms still require verification. The public route exposes reads only and checks Vercel country metadata. Keep trading disabled until venue eligibility is established. [Jupiter overview](https://developers.jup.ag/docs/prediction) · [Trading lifecycle](https://developers.jup.ag/docs/prediction/trading-lifecycle) · [Forecast](https://developers.jup.ag/docs/prediction/forecast)

## Cross-venue execution and recovery

Standard Jupiter order creation and later keeper fills prevent an atomic guarantee of both economic fills. Forecast’s single-venue swap does not establish that Jupiter permits modifying its prepared transaction or that a composed Phoenix transaction fits and simulates. No cross-venue atomic transaction was demonstrated. Batch wallet signing provides separate signatures.

For **Open Protected Position**, refresh both quotes and depth, construct the hedge, obtain wallet authorization, confirm its transaction, then reconcile actual settled contracts and fees. Resize the perp from those contracts, refresh its price and margin, obtain separate authorization, and reconcile the resulting lots. If the hedge partially fills, stop until the remainder is terminal and the user reviews resized exposure. If the second leg fails or is declined, surface the standalone hedge, its current exit quote and the separately authorized recovery choices. For **Protect Existing Position**, reread the current perp lots before authorizing the hedge and reconcile against the latest position afterward.

A stale quote needs a new quote and approval. After expiry or timeout, query signature status, venue order status and positions before rebuilding. Unknown status blocks retries. Insufficient collateral stops the affected leg. A changed fill or an unexpected position delta requires fresh sizing. A later event payout cannot supply immediate margin or prevent liquidation.

## Day 4 funding and open checks

At the observed BTC ask, 0.001 BTC is $60.132 notional. At the published first-tier maximum of 40×, the indicative margin floor is $1.5033. Adding the $5 prediction minimum gives **$6.5033 before fees, slippage, rent and SOL**. This assumes the account qualifies for that tier. It is neither a verified registration cost nor an adequate liquidation buffer. Obtain account-specific margin, registration and token-account rent, order fees and SOL network fees before deciding whether both legs fit the $10 ceiling. Any spend requires explicit Day 4 authorization.

Outstanding checks are keyed Jupiter access, Helius and sponsored fallback, region and wallet verification, unsigned Jupiter buy/sell/claim, and program-level simulation. Use the WSL run below with existing public account fixtures where available. Keep the wallet unfunded throughout Day 1. Return the NDJSON so the local results can be incorporated before approval.

## Commands and reproducibility

The principal repository and verification commands executed on Windows were:

```powershell
git init -b feat/day1-integration outputs/EventShield
# From outputs/EventShield
npm.cmd install --save-exact next react react-dom @ellipsis-labs/rise @wallet-standard/app @solana/web3.js lossless-json
npm.cmd install --save-dev --save-exact typescript @types/node @types/react vitest tsx
npm.cmd install --save-exact @solana/web3.js@1.98.4
npm.cmd install --package-lock-only --offline
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
node --import tsx scripts/day1-probe.ts > ../../work/probe.ndjson
$env:SPONSORED_RPC_URL='https://api.mainnet-beta.solana.com'
node --import tsx scripts/day1-probe.ts > ../../work/public-rpc.ndjson
```

The initial sandbox registry lookup returned `getaddrinfo ENOTFOUND registry.npmjs.org`; approved registry access succeeded. An exploratory `GET /v1/exchange` returned HTTP 404; the installed SDK identified the working snapshot path. An initial build hit Windows `EPERM: operation not permitted, mkdir` during prerendering; the approved build passed. None of these failures establishes a venue outage.

From WSL, use Node 24 and a Linux checkout so npm installs Linux binaries. Run only from an eligible location. Use a new destination for the initial clone:

```bash
git clone --branch feat/day1-integration /mnt/c/Users/dev/Documents/Codex/2026-12-02/files-pasted-by-the-user-eventshield/outputs/EventShield ~/eventshield-day1
cd ~/eventshield-day1
npm ci
cp -n .env.example .env.local
chmod 600 .env.local
nano .env.local
npm run typecheck && npm test
node --env-file=.env.local --import tsx scripts/day1-probe.ts > probe-local.ndjson
```

Set `JUPITER_API_KEY` and the complete `HELIUS_RPC_URL` in the local file. The sponsored URL and existing public owner/position addresses are optional. Provide only public wallet and position addresses to the probe. Share `probe-local.ndjson` and keep `.env.local` private. Day 2 awaits explicit approval.

