# EventShield Day 3 product report

**Review decision.** The read-only product is ready for review. Two fresh BTC markets passed indicative suitability, the small-position example exposed an excessive hedge, and an unfunded order reached Jupiter and returned a venue rejection. The complete funded execution and monitoring workflow remains unverified and partially implemented. Day 4 is not authorized. No wallets were funded and no transactions were signed or broadcast.

## Application and deployment

Branch `feat/day3-product-experience` starts at the approved Day 2 report `5536ff3`. Workspace and application commit `79fd34d`, public portfolio precision fix `d50b07e`, execution orchestration and evidence `13d4f02`, final candle validation and controls `f5efcae`. The feature branch was pushed to the private repository. Vercel reported success for the execution-orchestration revision. The link is a deployment record; local browser and API observations below do not establish availability from the deployment region. [Vercel deployment](https://vercel.com/nooboway/eventshield/6uydoVGmJhAxym4tjfUWAv4ychax)

Portfolio, Discover, Protection and Activity share a responsive page, hash navigation and the existing Wallet Standard control. Portfolio supports connected accounts, public read-only inspection and simulated BTC exposure. The builder accepts quantity, direction, budget, coverage target, horizon and assumed fee. Discovery filters by title or identifier and sorts by expiry. Chart bars and the scenario table consume Day 2 engine outputs. They show discrete paths rather than interpolating a continuous binary payoff. A fallback chart uses explicitly labelled historical Day 2 results.

The wallet control connects directly when one compatible wallet registers, lists multiple wallets, and offers mobile browse links or desktop installation links when none are detected. Account change and disconnect update the selected owner. Phantom and Solflare on physical phones, network switching and real signing capability were not independently verified in this run.

## Live portfolio and market evidence

A public Phoenix inspection returned **61 subaccounts at slot 476663346**. Subaccount zero reported equity of **$84.018956** and withdrawable quote collateral of **$65.492462**. The original implementation fetched books serially and encountered prices finer than micro-USD. The revised route uses available venue position values for reference normalization and preserves finer entry values in the source row. Missing or unrepresentable normalized values remain unavailable. An unfunded public owner’s Jupiter read returned an empty position list. That read and the disconnected browser screen are separate observations; an actual empty-wallet connection was not demonstrated.

| Simulated position | Contract | Result of application analysis |
|---|---|---|
| 0.1 BTC long | POLY-701501, $55K downside | At a $59,747 Phoenix reference, the $250 hypothetical budget bought an estimated 467.02 contracts. Acquisition was $247.520600 plus $2.475206 assumed fees. Net winning gain was $217.024194 against $474.70 of loss at the threshold, or **45.71% conditional coverage**. |
| 0.1 BTC short | POLY-701496, $100K upside | At a $59,747 reference, estimated acquisition was 4,081.88 contracts for $56.017930 plus $0.560180 assumed fees. The winning gain was $4,025.301890 against $4,025.30 of loss at the threshold. The position could suffer substantial losses before this distant trigger. |
| 0.001 BTC long | POLY-1339767, $50K downside | The minimum acquisition produced 21.56 contracts costing $5.001920 plus $0.050020 assumed fees. Net winning exposure exceeded the requested dollar target by **$6.782060**. Coverage was **169.73%** and the plan was unsuitable. |

These are separate timestamped snapshots using a 1% illustrative fee. No row represents an executable quote or a fill. The long and short examples passed indicative suitability at the captured times. Neither established that the trader could execute, exit early or survive liquidation. The screenshots show later reads, so their prices can differ from the table.

## Historical verification and suitability

The server extracts explicit Eastern-time observation dates from supported Binance BTCUSDT rules. It checks complete interior UTC days, opening and closing partial days at minute precision, and candidate crossing days at minute precision. It checks page lengths, successive timestamps, close boundaries and OHLC consistency. Only completed candles enter the result. A verified qualifying minute is sufficient for a positive result; a negative result requires complete coverage through the stated cutoff.

The $55K and $100K cases began November 24, 2025 at 19:00 UTC. Both returned `no_prior_touch_verified` through the initial completed-minute cutoff. A later request returned `unknown` with `Incomplete candle coverage`; preparation stopped. A subsequent complete read restored `no_prior_touch_verified` for the $55K market. No live positive touch is claimed. Synthetic tests exercise a positive touch at equality, gaps, partial days, invalid candles and source failure. Missing explicit tradability on a standard POLY market can pass indicative assessment when the remaining checks pass. Unsupported observation grammars remain conditional.

## Execution, recovery and monitoring

The server exposes read-only workspace GETs and a separate same-origin POST for unsigned inspection. Existing-position preparation rereads the owner’s subaccount and signed lots. Proposed-position preparation reassesses the selected hedge. Sale and claim inspection check venue holdings, and claim additionally requires a claimable position. The server checks the required signer in a returned transaction. It sends no signature request or broadcast.

An unfunded first-leg build reached Jupiter and returned **HTTP 400, INSUFFICIENT_FUNDS**, request `506a5a6f-9997-4d52-bf79-2336370c2d33`. No transaction bytes were available for that attempt. No successful Day 3 program simulation, confirmed trade, fill, sale or redemption was observed.

The execution-session module accepts separate quote, authorization, persistence, submission, confirmation and reconciliation functions. Synthetic tests verify that a duplicate click cannot submit twice, an expired quote or switched account prevents submission, an ambiguous submission retains its original receipt, a partial fill blocks leg two, and a rejected second authorization leaves a standalone hedge. Activity offers a labelled synthetic recovery rehearsal and reads actual connected-wallet prediction holdings. Connected views refresh periodically. Production signing/submission ports, durable receipt recovery across reloads, actual cross-venue position association, realized combined PnL and account-specific resizing against a funded terminal fill still require integration. The rehearsal is not a live execution record.

## Infrastructure, tests and browser evidence

Public reads use a bounded in-memory cache and coalesce matching in-flight requests. Wallet-specific reads and transaction preparation use uncached requests. Jupiter GETs may retry once on a short Retry-After; transaction builders are not retried. A global upstream concurrency limiter, comprehensive stale fallback coverage and sponsored RPC failover were not verified. Credentials remain server-side. Day 2 independently observed the configured Helius hostname. No fresh sponsored-provider claim is made.

Type checking and the production build passed on Next.js 16.4.6 and React 19.3.1. **43 Vitest tests passed in ten files**, including prior engine regressions. Headless Chrome verified desktop and mobile layouts, wallet selection, discovery, both directional builders, small-position overhedging and the partial-fill recovery rehearsal. The completed main browser run reported no page errors. Separate browser checks verified public inspection and the disconnected state. Actual screenshots are in `docs/screenshots`; they are captures of the application during development. Some labels changed in later commits.

The implementation is strongest for BTC direct-event analysis. The full requested asset and macro-assumption editing experience, independently verified exit proceeds, funded workflow recovery and deploy-region API verification remain incomplete. Do not treat passing local tests as acceptance of those requirements.

## Day 4 funding and sequence

The observed SOL reference ask was **$72.14** at Phoenix slot 476662569. At that reference, the historical 5,360-byte trader-account rent sample of 0.02787904 SOL is about **$2.01**, and a classic 165-byte token-account rent sample is about **$0.11**. These are conditional initialization estimates. Rent is potentially recoverable only where account closure is supported. A $5 minimum prediction purchase is event capital at risk. Perp margin is separately posted collateral. Trading, priority, network and recovery fees are additional. A designated Day 4 wallet, its actual SOL and USDC balances, its registration layout and its all-in costs have not been established. **$20 remains a ceiling, not a verified sufficient budget.**

After separate approval, identify the wallet and inspect balances and existing accounts. Price and simulate registration, token-account setup and both exits first. Refresh event eligibility, candle history, depth, fees and collateral. Request authorization for the smallest appropriate first leg. Confirm its signature, reconcile actual keeper fills and recalculate coverage. Only then reassess a conservatively sized perp and request separate authorization. If the terminal fill is insufficient, the second leg is declined or recovery costs exceed the ceiling, stop with the actual position visible. Reserve funds for closure before committing capital. A narrower first validation is wallet connectivity, unsigned builds and simulations, followed by one independently authorized minimum event purchase and exit if affordable. No increase in leverage is assumed.

## Reproduction

From the feature branch in WSL:

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

Open localhost:3000. Select Simulate, choose 0.1 BTC long or short, then open Protection and select the corresponding contract above. For the minimum-order example, select 0.001 BTC long and the $50K contract. Under Inspect trader, choose Use public example. Live prices, historical coverage, regional restrictions and ordering can change.

For screenshot reproduction with Chrome installed, run the app, then in another terminal:

```bash
npm install --prefix /tmp/eventshield-browser playwright-core
mkdir -p docs/screenshots
NODE_PATH=/tmp/eventshield-browser/node_modules CHROME_BIN="$(command -v google-chrome)" BASE_URL=http://localhost:3000 SHOTS="$PWD/docs/screenshots" node scripts/day3-browser.cjs
```

The local live checks called GET /api/workspace for reference, events, trader, positions and analysis, and POST /api/prepare for the unfunded first leg. Raw and abbreviated responses are retained under `docs/evidence/day3-*`. Day 4 remains gated on review, wallet-specific funding evidence, execution integration and explicit authorization.

## Designated wallet inspection

At confirmed slot 476698480 the configured RPC returned 0 lamports for public wallet
`4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a`. A separate confirmed query
for classic mainnet USDC accounts owned by that address returned an empty array.
Trader registration, exact initialization rent, closure reserve and all-in cost remain unresolved.
The $20 ceiling has not been established as sufficient.

Reproduce the two reads from WSL with the existing server-side RPC configuration:

```bash
DAY4_TEST_WALLET_PUBKEY=4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a node --env-file=.env.local --import tsx scripts/day4-wallet-read.ts
```
