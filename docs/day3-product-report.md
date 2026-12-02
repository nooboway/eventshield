# EventShield Day 3 product report

**Decision. Day 3 remains open.** The preview serves the BTC risk workspace, both venue reads work from the deployment, and the server reports execution disabled. The implementation can inspect unsigned transactions, recover wallet-scoped receipts, look up keeper evidence and prepare a resized Phoenix order. Neither strategy has passed an end-to-end authorization and recovery test through its actual application routes. No funds moved. Day 4 remains unauthorized.

## Build and deployment

Branch `feat/day3-product-experience`. The patch preserves the designated wallet inspection at `0a728a1`. Commits `32a7029`, `a47bbaf`, `f280967` and `d78d4fb` add inspection, signing ports, receipts, fill reconciliation and resizing. Application commit `05234ba` adds regression coverage, shared read coalescing and the repaired build. Vercel marked this feature preview Ready. The authenticated desktop browser rendered Portfolio overview. Unauthenticated API requests received HTTP 302 from Vercel Authentication. Production promotion and physical-phone wallet connectivity were not verified. [Verified application preview](https://eventshield-qzuut8qam-nooboway.vercel.app/) · [Deployment record](https://vercel.com/nooboway/eventshield/FFcZTvHh97D4wjKhEddRqaHbTXHL)

| Authenticated preview read | Actual response |
|---|---|
| GET /api/execution | `{"configured":false,"authorizationAvailable":false}` |
| GET /api/workspace?view=reference | `{"price":"59679","at":1796244504292}` |
| GET /api/jupiter?view=status | `{"trading_active":true}` |

## Execution gate checklist

| Requirement | Implementation and evidence | Status |
|---|---|---|
| Wallet authorization | `app/authorize.tsx` uses the selected wallet, reads authoritative review status and delegates to `product/signing.ts`. The sign-only path checks version, account, SHA-256 message digest, Ed25519 signatures and exact signed message. It persists the first signature for fully signed transactions before calling transport. | Isolated sign-only, rejected gate and storage-failure tests passed. Physical wallet untested. |
| Fallback and submission | The sign-and-send path persists intent first, requires direct RPC compatibility, and records missing signatures as unknown. The server checks the gate, origin, region, approval lifetime, block height, digest and signatures. It consumes a process-local approval before transport. RPC uses zero retries. The Jupiter path preserves the original execution context. | Fallback tested with an isolated wallet. Neither transport was exercised on mainnet. A review handled on another server instance can expire without submission. |
| Authoritative disablement | `app/api/execution/route.ts` rejects POST before dispatch when disabled. A public flag alone cannot authorize the server. | Verified through the actual handler test and local HTTP 403. Verified disabled status on Vercel. |
| ALT and financial inspection | `transactions/review.ts` resolves all lookup tables, retrieves writable account pre-state and requests unsigned simulation with the original blockhash, inner instructions and post-state. `effects.ts`, `buy-effects.ts` and `buy-terms.ts` compare token authority, mint, USDC debit and credit, SOL fees, slot, quote metadata and signer identities. | Tested missing tables, simulated failure, changed token state, unexpected balances and escrow attribution. Inner instructions are collected. Complete semantic decoding of arbitrary CPI and supported initialization or closure remains open. Unverified effects block authorization. |
| Phoenix inspection | `transactions/phoenix-review.ts` compares the complete message to the expected Rise SDK instruction, including account permissions, instruction bytes, owner and deployment. | Mutation and fee payer tests passed. Standalone registration, deposit, withdrawal and multi-instruction execution acceptance remain open. |
| Protect Existing Position | Preparation rereads the subaccount and signed BTC lots, refreshes suitability, builds the Jupiter buy and compares actual build terms. Public inspection mode cannot enter this preparation flow. | Unsigned path implemented. The buy route cannot currently issue a usable approval. It lacks an independently established escrow authority and always adds an unresolved funding and reserve reason. Changing both flags would still leave this workflow blocked. |
| Open Protected Position | `product/fill.ts` requires a filled order, exact wallet, order, market, outcome, held quantity, costs and fees. `api/prepare-perp` refreshes both venues, rejects existing BTC exposure on the default subaccount, recalculates affordable whole lots and inspects the unsigned Phoenix instruction. | Sizing and wrong-wallet/partial-fill rejection tested. Full-notional margin is conservative. The reserve is a user assumption. Second-leg authorization, submission and post-fill verification remain open. |
| Durable recovery | `product/receipts.ts` scopes browser records by wallet, mainnet and approved message. Activity reloads records and queries chain and venue evidence. Unknown outcomes retain available identifiers. Signed payloads and secrets are excluded from storage. | Reload isolation and same-message duplicate rejection tested. A replacement transaction can have a different digest. Cross-tab locking and duplicate prevention across replacement messages remain open. |
| Monitoring and closing | `api/reconcile` separately reads chain confirmation, keeper status, history, event holdings and Phoenix subaccount exposure. Activity can inspect a sale or a claim for an owned, eligible position. | Matching holdings alone cannot establish order attribution. Multiple fills, paginated histories, realized combined PnL and fully authorized exits remain open. |
| Request management | Jupiter reads share a process-local queue with 1,050 ms spacing. Concurrent identical GETs coalesce. Settled wallet reads are discarded. Short GET retries remain bounded. Builders and submissions bypass read coalescing. | Concurrent-read test passed. This limit applies per server instance. The account’s effective free-tier allowance was not independently confirmed. |

The earlier execution-session state machine still has synthetic coverage. The new application routes do not drive one complete session through both legs. Closing this gap requires an application-level test using a synthetic wallet, RPC and venue, covering preparation through terminal fill, reload and a separately approved Phoenix leg. Funding the wallet would not correct these implementation gaps.

Jupiter documents that standard orders enter keeper matching after on-chain creation. The application checks order status separately. Forecast uses a distinct atomic execution model. Funded build payloads, escrow relationships and the final signature response for each submission mechanism still need independent validation. [Jupiter order lifecycle](https://developers.jup.ag/docs/prediction/open-positions) · [Position and history fields](https://developers.jup.ag/docs/prediction/position-data)

## Portfolio and market evidence

The earlier public Phoenix inspection returned 61 subaccounts at slot 476663346. Subaccount zero had $84.018956 equity and $65.492462 withdrawable collateral. For simulated 0.1 BTC long exposure, POLY-701501 produced 45.71% indicative conditional coverage at a $59,747 BTC reference. For a 0.1 BTC short, POLY-701496 produced an estimated $4,025.301890 net winning gain against a $4,025.30 threshold loss. The distant trigger leaves substantial losses possible beforehand. For a 0.001 BTC long, the POLY-1339767 minimum purchase produced 169.73% coverage and an unsuitable plan. The examples used a 1% assumed fee. No executable quote or actual fill was observed.

The supported historical check found no prior touch through its completed-minute cutoff for the $55K and $100K examples. An incomplete candle response separately returned unknown and blocked preparation. The prior unfunded buy returned HTTP 400 INSUFFICIENT_FUNDS, request `506a5a6f-9997-4d52-bf79-2336370c2d33`. These observations and the UI captures are retained in the repository. [Baseline report](https://github.com/nooboway/eventshield/blob/5ea5cf2/docs/day3-product-report.md) · [Application screenshots](https://github.com/nooboway/eventshield/tree/05234ba/docs/screenshots)

## Designated wallet and $20 ceiling

The read-only probe used `4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a`. Confirmed RPC returned zero lamports at slot 476707173 and zero USDC token accounts at slot 476707172. Jupiter returned an empty position list. Phoenix reported zero subaccounts. The Rise registration instruction targeted the deployed program `EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih`. Its writable registration account `aKGTNdvaDCU2xRizpvUyK4C4N7a7hU1SJNVmPUmKLaB` was absent at slot 476707184.

RPC quoted 1,488,440 lamports for 165 bytes and 27,879,040 lamports for 5,360 bytes. Those are verified size-specific rent quotes. The trader allocation size for this wallet is an estimate. At the earlier $72.14 SOL reference those amounts total about $2.12. A $5 minimum event purchase would leave about $12.88 of the $20 ceiling before perp collateral, fees, other initialization and recovery. Actual all-in cost and exit reserve remain unavailable. No successful funded simulation, signature, submission, confirmation, fill, closure or redemption was observed.

## Verification and reproduction

59 tests passed in 19 files. Type checking passed. The production build passed with Next.js 16.4.6, React 19.3.1 and webpack. The default Turbopack build had failed during CSS worker resolution. The build script now selects webpack and the Linux lockfile repair is included. A local production smoke check returned portfolio HTTP 200, disabled execution POST HTTP 403 and invalid recovery identifier HTTP 400. The authenticated Vercel browser checks above used deployment commit 05234ba.

From WSL, with the existing server credentials in .env.local:

```bash
cd ~/eventshield-day1
git switch feat/day3-product-experience
npm ci
npm run typecheck
npm test
npm run build
DAY4_TEST_WALLET_PUBKEY=4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a node --env-file=.env.local --import tsx scripts/day4-wallet-read.ts
npx next start --hostname 127.0.0.1 --port 3035
```

From a second WSL terminal:

```bash
curl -i http://127.0.0.1:3035/api/execution
curl -i -X POST http://127.0.0.1:3035/api/execution
curl -i 'http://127.0.0.1:3035/api/workspace?view=reference'
curl -i 'http://127.0.0.1:3035/api/jupiter?view=status'
```

## Day 4 decision

Keep EVENTSHIELD_LIVE_EXECUTION_ENABLED and NEXT_PUBLIC_LIVE_EXECUTION_ENABLED false. No flag change alone makes this revision ready for funded execution. After the remaining implementation passes isolated end-to-end tests and receives independent review, refresh designated-wallet balances and account layout, price initialization and both exits, simulate, verify escrow and fees, and reserve closure funds. Only after separate authorization could a minimum first leg be considered. Reconcile its actual terminal fill, reassess affordable lots and obtain separate authorization for any second leg. A failed, partial or unverifiable order must leave the outstanding position visible. The $20 ceiling and explicit Day 4 approval still apply.
