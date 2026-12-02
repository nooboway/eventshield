# EventShield Day 2 risk engine report

**Ready for independent review of the read-only comparison interface.** The engine now models long and short exposure, selects the outcome from the resolution rule, and withholds recommendations when the evidence cannot establish suitability. There were no funded transactions. The feature branch is `feat/day2-risk-engine`. The original engine is `d0ae858`, its accepted comparison report is preserved at `e8dd54d`, and the completion patch is `da9d2a0`.

## Resolution and horizon

For a long, an adverse threshold lies below the reference price. For a short it lies above. A qualifying downward touch can protect the long through YES; an upward touch can protect the short through YES. Buying NO on the opposite touch is rejected because the price can touch first and subsequently reverse. For a terminal rule, the two outcomes partition the single specified closing observation. A long can use NO on “close above $55” at a $60 reference, including equality; a short can use NO on “close below $65”. Strict and inclusive predicates are evaluated separately. Terminal examples use deterministic fixtures. Unrecognized wording, extra conditions, contradictory titles and unsupported reference sources require review.

The assessment distinguishes observation start and end, acquisition, intended protection start and end, contract expiry, planned hedge exit and settlement availability. A touch contract bought mid-window requires verified prior history. An early hedge sale requires a resale price, an early perp close fixes perp PnL at its exit, and keeping the prediction position can leave event exposure after the protection period. Terminal settlement at a different time from the intended exit cannot stand in for exit protection. Unknown settlement time stays unavailable. The caller must establish contract times and prior history from independent evidence.

## Live evidence and conditional scenarios

Fresh read-only checks used a $59,794 Phoenix reference and simulated positions of +0.01 and −0.01 BTC. Each example used a $10 budget, a 100% conditional target and an illustrative 1% acquisition fee. Both contracts reference Binance one-minute candles beginning November 24, 2025, before acquisition. Their open status and displayed depth could not establish prior path history or executable tradability. **Both live recommendations were withheld.** The following calculations explicitly assume no earlier qualifying touch and a qualifying Binance touch at the corresponding Phoenix exit price.

| Position and market | Observed YES ask and depth | Estimated contracts and outlay | Perp loss at touch | Net hedge gain at settlement | Conditional coverage |
|---|---:|---:|---:|---:|---:|
| Long, $55K downside, POLY-701501 | $0.50 × 1,361.99 | 19.80 for $9.999 | $47.94 | $9.801 | 20.44% |
| Short, $100K upside, POLY-701496 | $0.013 × 40 | 407.79 for $5.725751 | $402.06 | $402.064249 | 100.00% rounded |

The short estimate consumes multiple levels because only 40 contracts were displayed at the best ask. The fixed payout leaves substantial losses possible beyond $100K, and none of it supplies Phoenix collateral before settlement. The long leaves $38.139 of loss even after the assumed payout. These are scenario estimates, with no executable quote or fill. Raw observations and outputs are in `docs/evidence/day2-patch.ndjson`.

## Overhedging and evidence

Sizing reports target basis points, estimated achievable basis points, desired net payout, excess net payout, and suitability. The rounding allowance is less than $0.01 of excess net payout, the maximum gross payout of one contract increment. Larger excess from the minimum acquisition is unsuitable for automatic selection. The original roughly 430%, 765% and 169% cases therefore exceed the 100% target materially. In a deterministic example, a $5 minimum at 10¢ bought 50 contracts, yielding $45 net against $6 desired: $39 excess. The frontier excludes a candidate flagged unsuitable. Different horizon records are compared separately.

Day 3 should consume `protectionEstimate` from `src/risk/protection.ts`. The response distinguishes historical or indicative book inputs, assumed fees, unresolved tradability, and unavailable executable quotes and actual fills. Separate evidence types require a quote identifier and expiry for executable evidence and a signature for actual evidence. The estimator does not generate either. Callers must carry suitability into the frontier and must verify execution evidence before reconciliation.

## Verification and limits

Type checking, 33 tests across seven files, and the Next.js production build passed. Tests exercised equality on both sides of terminal thresholds, recovery after an opposite touch, unknown historical paths, mismatched protection windows, early hedge exit, minimum-size excess and incompatible expiry comparisons. Historical rule fixtures from both directions also exercised the scenario PnL path. One new fixture initially omitted its native lot exponent; type checking caught it before the successful run.

Reproduction commands are `npm run typecheck`, `npm test`, `npm run build`, and `node --import tsx scripts/day2-patch-demo.ts`. The live demonstration used Windows network access. The branch checks ran in WSL.

The accepted fixed-point conventions, original four-market comparison, cross-margin limitations and account-rent evidence remain documented in the preceding report revision and its NDJSON files. Conservative rule recognition remains deliberately narrow. The patch does not independently reconstruct Binance candle history, establish an exact venue fee, predict settlement latency or prove liquidation safety. No Day 3 UI or Day 4 execution work was undertaken.
