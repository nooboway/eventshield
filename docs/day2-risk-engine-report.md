# EventShield Day 2 risk engine report

**Review decision.** The read-only engine processed fresh Phoenix and Jupiter responses for all four requested BTC markets. Its results support a conditional protection comparison. Day 3 should keep estimates, executable quotes and reconciled fills visibly separate. No funds moved. Branch `feat/day2-risk-engine` starts at `f1b9f35`; implementation and evidence commit `d0ae858`.

## Live comparison

On December 2, 2026, the demonstration used a fresh Phoenix BTC ask of **$59,877** and a simulated long of **0.001 BTC**, a one-day protection horizon, a $10 hypothetical budget and a target of 100% of the loss at each contract’s own threshold. Fees below are a **1% sensitivity assumption**. Actual Jupiter fees require a venue quote. The $5 acquisition minimum causes substantial overcoverage for some small example losses.

| BTC downside market | Expiry group | Implied YES ask | Contracts at ask | Estimated purchase | Cost including assumed fee | Perp loss at threshold | Conditional coverage |
|---|---|---:|---:|---:|---:|---:|---:|
| POLY-701501 · $55K | Year-end | $0.510 | 1,257.28 | 10.06 | $5.181906 | $4.877 | 100.02% |
| POLY-7468905 · $56K | Early December | $0.230 | 4,368.87 | 21.74 | $5.050202 | $3.877 | 430.48% |
| POLY-7468908 · $54K | Early December | $0.100 | 214 | 50 | $5.05 | $5.877 | 764.84% |
| POLY-1339767 · $50K | Year-end | $0.230 | 59 | 21.74 | $5.050202 | $9.877 | 168.97% |

The two 23¢ contracts illustrate why premium alone is insufficient. The $56K contract triggers after a smaller decline but expires sooner. The $50K contract can leave a large loss entirely uncovered before its threshold. All four estimated purchases fit within the observed first level. None had an executable order quote or a confirmed fill. The 51¢ contract merits a high-premium warning and remains eligible. The full records include market IDs, original resolution rules, close timestamps, book prices, depth and estimates in `docs/evidence/day2-live.ndjson`.

## What the $55K hedge actually covers

The reference event pays YES for a qualifying **Binance BTC/USDT one-minute candle low**. These examples assume aligned Phoenix prices and Binance path observations during the qualifying period. A Phoenix print alone cannot establish a winning outcome. Values below are USD, measured from the reference ask, after final settlement with the illustrative fee.

| Assumed path | Unprotected perp | Gross payout | Combined PnL |
|---|---:|---:|---:|
| Touch $55K and stay there | −4.877 | 10.06 | +0.001094 |
| Touch $55K then recover to $59,877 | 0 | 10.06 | +4.878094 |
| Reach $56K, expire without touching $55K | −3.877 | 0 | −9.058906 |
| Reach $45K after touching $55K | −14.877 | 10.06 | −9.998906 |
| Appreciate to $70K without a touch | +10.123 | 0 | +4.941094 |

Coverage at one threshold does not extend proportionally beyond it. Before settlement, predicted proceeds contribute **zero** Phoenix collateral. Early close requires the close price. Liquidation requires the liquidation exit price and may incur additional costs. Without path evidence the touch result is unknown; a winning outcome can coincide with zero perp loss.

## Interfaces, methods and limitations

- **Exposure.** `portfolio.ts` accepts the Rise trader snapshot and symbol metadata, retaining subaccounts, signed lots, original position rows, collateral and margin fields. Missing market metadata yields an unavailable normalized position. Missing margin stays unknown. Historical live fixtures validate a multi-subaccount account and $58.525661 withdrawable quote collateral. Withdrawable collateral and account equity have separate fields.
- **Precision.** Installed Rise 0.11.1 implements base units as lots divided by ten to the signed lot exponent. One lot at −2 represents 100 units; at zero it represents one; at +4 it represents 0.0001. The engine uses integer powers, exact strings and bigint. Off-grid quantities are rejected. USD values truncate toward zero at micro-USD precision; acquisition costs round up. Signed quantity times reference price gives signed value, absolute value gives notional, and signed quantity times price change gives perp PnL.
- **Eligibility and quality.** `engine.ts` checks individual status, resolution, explicit tradability denial, positive depth, receipt freshness and protection window. Its automatic YES rule recognizer supports a narrow Binance candle-touch grammar with an adverse threshold and matching underlying. Unsupported or ambiguous rules and unmatched direction are withheld. Macro matching identifies FOMC text for assumption-driven analysis. It does not infer an asset-price response. The five basis fields cover asset, reference, time, resolution and settlement. A 30-second receipt window is an implementation assumption, not venue-guaranteed freshness. Missing explicit tradability is accepted only alongside other indications including open status and observed depth; executable status remains unverified.
- **Sizing.** Opposite-side binary bids imply asks at one dollar minus the bid. The demo uses the decimal-dollar ladder; cent fields can round distinct prices to the same integer. The engine consumes ascending asks in 0.01-contract steps, with a budget inclusive of assumed fees, a minimum acquisition and an optional venue maximum. Net winning PnL equals contracts times $1 less acquisition and fees. Losing PnL equals negative outlay. Conditional coverage divides hedge PnL by positive perp loss. Residual loss equals the positive part of negative combined PnL. Callers must supply the applicable venue limits and fee assumptions. [Jupiter orderbook reference](https://developers.jup.ag/docs/api-reference/prediction/get-orderbook)
- **Comparison and stress.** `frontier` retains non-dominated alternatives only within caller-defined comparable horizons and scenario vectors. `stress.ts` separates pending cash, eventual payout, realized close assumptions and collateral warnings. Mark value and exit proceeds remain unavailable without an exit quote. `reconcileCoverage` accepts realized costs and quantities from an independently verified fill; it does not verify signatures. Available liquidation information must be supplied by the venue. Cross-margin maintenance and account equity span multiple positions, and the engine does not derive a liquidation boundary from leverage.

## Provider, registration and funding

The new RPC transport hook records provider slot, hostname, timestamp and HTTP status. The rent probe received HTTP 200 from `mainnet.helius-rpc.com` using the Helius configuration. No URL path, query or credential is recorded. Failover was deferred.

The Rise registration builder identifies a writable trader account and payer, a readonly trader authority and the System Program. The fresh probe trader account did not exist. The historical trader’s program-owned account occupied **5,360 bytes**; the configured RPC returned **27,879,040 lamports** for rent exemption at that size. A classic 165-byte token account would require **1,488,440 lamports** if needed. Existing accounts, account layout, sponsorship and token program affect the incremental requirement. These observations do not establish that a new account must have the sampled size. Evidence is in `docs/evidence/day2-rent.ndjson`. Day 4 still requires wallet-specific initialization, margin, execution fees and SOL valuation before assessing the $10 ceiling.

## Verification and readiness

Type checking and production build passed. **25 tests passed across six files.** Synthetic tests cover signed exponent round trips, large integers, precision rejection, missing paths, opposite directions, off-grid depth, fee-inclusive budgets, minimums, caps, liquidation timing, explicit macro assumptions and dominance. A historical fixture exposed omitted position arrays; the adapter now reports their availability separately. A live comparison exposed lossy cent prices; switching to the dollar ladder recovered the $50K comparison. Passing tests establish the asserted arithmetic and failure cases, not protocol execution or liquidation safety.

The initial WSL live run failed with `getaddrinfo EAI_AGAIN perp-api.phoenix.trade`. A keyless Windows run succeeded. The configured WSL rent probe also succeeded. Reproduction from the Day 2 checkout:

```bash
npm run typecheck
npm test
npm run build
node --env-file=.env.local --import tsx scripts/day2-demo.ts
node --env-file=.env.local --import tsx scripts/day2-rent.ts
```

The successful keyless demo command was `node --import tsx scripts/day2-demo.ts`. All exposure in that demonstration was simulated. Historical Day 1 responses remain distinctly labelled.

**Scope remaining.** Automatic rule recognition covers a subset of touch contracts. Generic terminal-price contracts, arbitrary macro rules, NO-side recommendations, eligibility across all providers, exact fee quotations, and independently verified liquidation boundaries are outside the demonstrated coverage. The interface can support a read-only Day 3 comparison for recognized contracts; a general recommendation or transaction flow requires further verification. Wallet testing, regional eligibility, RPC failover, funded transaction construction, successful program simulation, mainnet execution, sale, redemption and fill reconciliation remain deferred. Day 3 has not started.
