# EventShield Pre-4B closure report

**Decision. Phoenix registration is a candidate for separate owner approval. All subsequent funded steps remain no-go.** The disabled production registration handler previously returned HTTP 200, a successful unsigned simulation, capability flags 62 and a 10,000-lamport network fee. Simulated rent was 27,879,040 lamports, for a total 27,889,040 lamports. No signature, submission, swap or funding occurred.

## Implementation and Jupiter evidence

Branch feat/day4-mainnet-validation started at 557113f. Commit 0fb714e constrains managed execution destinations and adds keeper-sale reconciliation. Commit af53fde runs the production custody component in the unsigned probe. Commit 05e65d2 enforces managed pre-signature checks.

Helius's catalog explicitly identifies Prediction program 3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp. The configured Helius RPC returned JSON-RPC -32601 for describeProgram. The catalog does not establish a complete, version-matched account decoder for the observed CreateOrder2 transaction. The committed program allowlist remains empty. The inline diagnostic configuration applied only to the probe. [Helius Prediction program catalog](https://www.helius.dev/parsed-data/jupiter/prediction-market)

The managed execution adapter recognizes the documented Prediction route and the observed relative /api/v1/execute alias. It sends only to the fixed Prediction /execute endpoint using the original context. It refuses missing or unsupported metadata, preserves an available returned signature for reconciliation, and treats missing identifiers as unknown without retries. The managed buy requires valid pre-existing additional signatures. Submission requires each Jupiter signer to verify against the unchanged message. The existing Phoenix delegated signer exception is separate. The endpoint test used a mocked adapter and never contacted submission infrastructure.

A fresh unsigned 5 USDC build quoted 7.6 contracts. Both Helius and OrbitFlare returned custody post-state. The application custody component derived the same JupUSD order ATA on both RPCs and verified a credit of 4,996,748 native units matching orderCostUsd. Quoted new size was 4,871,600 micro-USD and estimated fees were 114,922 micro-USD. The residual was 10,226 micro-USD, versus 8,221 previously. Its purpose remains unverified. A blanket sub-cent tolerance would fail to explain the new result. The production purchase gate therefore still lacks verified order identity and complete route accounting. No actionable approval or diagnostic review envelope was produced.

The keeper reconciliation handler distinguishes pending, partial, failed, unknown and terminal status. It reports realized proceeds only from a matching terminal sale history entry. Completion additionally requires explicit zero remaining contracts. Absent holdings and ambiguous multi-row history remain unresolved. The production sale preparation path still requires immediate effects and cannot authorize a standard keeper-settled sale. Persisting and recovering a real pending-sale receipt therefore remains unfinished.

## Phoenix exits, wallet and budget

The designated wallet held 129,122,533 lamports at slot 477128732 and 10.111997 USDC at slot 477128733. Phoenix returned zero subaccounts and the registration account was absent. Jupiter subsequently returned zero holdings. The SOL ask was $69.50, implying roughly $19.09 in liquid balances at that observation. This mark is distinct from historical funding cost.

The inspected withdrawal queue showed no queued amount at slot 477128742. Rise's quoteLotsToUsd converts each 500,000-lot withdrawal or enqueuing fee to $0.50. The combined applicability and timing remain unverified. Registration alone is about $1.94 at the observed SOL ask. An additional 165-byte account costs 1,488,440 lamports in rent. Initialized trader state is required for independent deposit re-simulation. Deposited collateral is required for actual withdrawal readiness. An open position is required for funded reduce-only readiness.

POLY-701501 was closed. POLY-701496 and POLY-1339767 were open at observation, but no economically suitable live cross-venue strategy was established. A freshly quoted event deposit leaves 5.111997 USDC before collateral, fees and recovery reserves. The all-in reserve and feasibility within $20 remain unresolved.

## Verification and deployment

WSL type checking, 68 tests in 25 files, and the production build passed. New tests cover fixed destination mapping, context preservation, ambiguous submission, disabled execution and keeper status versus proceeds. The known Vercel branch preview returned HTTP 302 to an anonymous request. No latest Day 4 deployment or signed-out read API verification was completed. The owner can select an unprotected Production domain or adjust Vercel Project Settings → Deployment Protection for the intended judge environment, then verify access signed out. [Known preview](https://eventshield-git-feat-day3-product-experience-nooboway.vercel.app/)

From WSL with both execution flags false and existing credentials in .env.local:

```bash
npm run typecheck
npm test
npm run build
JUPITER_VERIFIED_PREDICTION_PROGRAMS=3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp node --env-file=.env.local --import tsx scripts/day4-preflight.ts
DAY4_TEST_WALLET_PUBKEY=4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a node --env-file=.env.local --import tsx scripts/day4-wallet-read.ts
```

## Sequential Stage 4B decision

1. **Phoenix registration only — candidate for separate authorization.** Refresh the unsigned preparation and fee, approve registration alone, and reconcile the trader authority and both collateral permissions after confirmation. Owner approval remains required.
2. **Collateral deposit — no-go.** After confirmed registration, re-simulate deposit and establish applicable withdrawal and queue costs. The registered account and a defensible reserve are prerequisites.
3. **Jupiter acquisition — no-go.** The order decoder and complete route semantics require protocol evidence. The final production gate and diagnostic envelope, plus keeper sale authorization and recoverable receipts, need application work.
4. **Perp leg and exits — no-go.** An appropriate confirmed hedge fill, conservative margin, initialized funded Phoenix position and closure reserve are prerequisites. Do not increase leverage or exceed $20.

Execution remains disabled. Stop for independent review. Each irreversible action requires separate authorization.
