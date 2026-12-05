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

## Focused Jupiter closure after 02a1446

**Decision.** The routed buy passes the financial checks for the observed unsigned message. The production inspector still rejects the buy at market identity verification. The keeper-sale path passed an isolated lifecycle fixture. Public production deployment is pending Vercel authentication.

### Order identity

The on-chain Anchor interface at the program-derived IDL account describes the Order and Position accounts and the older create_order instruction. Its older 12-account instruction is distinct from the observed 13-account CreateOrder2. The targeted probe reads that interface directly. The implemented decoder checks the observed discriminator, length-prefixed external ID and market key, outcome and direction bits, micro-contract quantity, limit price, deposit, and market-order/no-integrator suffix. Additional bytes fail inspection.

The inspector checks payer, signing authority, wallet, vault PDA, position, order, wallet JupUSD ATA, mint, order ATA and program roles. The newly created Prediction-owned Order must independently encode the same owner, position, pending status, market key, outcome, direction, quantity and limit. Source files are src/transactions/order-identity.ts and src/transactions/routed-buy.ts.

The market field contains 16350a28982972e54400a825de66b4d8. The build identifies this as POLY-1339767. Neither the decoded Order nor the fetched market record independently establishes that alias. JUPITER_VERIFIED_MARKET_HASHES defaults to an empty server-side map. A protocol-published mapping, reproducible documented derivation, or independently verified settlement record tying both identifiers together would close the gap. Copying the pair from this report would defeat the check. No funded buy approval envelope was issued.

### Acquisition expenditure

The targeted unsigned inspection at slot 477134894 independently reproduced 5,000,000 micro-USDC spent and 4,996,748 micro-JupUSD credited to canonical order custody. For 7.60 contracts at 641,000 micro-USD, quoted notional was 4,871,600 and estimated fees were 114,922. The difference of 10,226 is inside custody. Its eventual allocation and realized fees remain unknown.

The final routed inspector additionally derived both Manifest vault addresses from a single Manifest-owned market and the two mints. At slot 477135723 it verified the same 5 USDC wallet expenditure for order 96ESy3HhZk8gERZUQwkJatmTbYkMvcUyPuxwXuKoF6bY. Custody received 4,996,715 micro-JupUSD. Quoted notional was 4,872,720 for 7.71 contracts, estimated fees were 115,384, and unallocated custody was 8,611. Account rent totaled 7,330,440 lamports. The inspector reconciled the wallet SOL delta to rent plus the RPC message fee. It checked the three token transfers, the wallet intermediate ATA, token post-states and counterparties. Both observations used matching confirmed pre-state and simulation slots. This evidence covers the observed fresh-position route only. Unrecognized layouts or account changes fail closed.

### Keeper sales

Preparation now dispatches standard sales separately from claims. src/transactions/keeper-sale.ts checks the existing on-chain position, full micro-contract quantity, price floor, side, order key, managed signer, CPI account creation, allowed rent and message fee. The pending position must retain the contracts and acquire one open order. A sale approval carries the new order and existing position as separate identifiers. The persisted sale association selects keeper reconciliation after reload. Reconciliation reads Jupiter independently of Phoenix and withholds realized proceeds until confirmation and settlement evidence agree.

The isolated fixture exercises preparation, the approval envelope, unknown-outcome receipt persistence, reload, pending and terminal reconciliation, a substituted outcome and an extra wallet debit. It uses synthetic keys and account states. No owned live sale fixture was available. The actual provider sale account layout, signer lifecycle and account creation pattern still require a position-dependent unsigned simulation before Stage 4B.

### Verification and deployment

WSL type checking, all 69 tests across 26 files, and the production build passed. The focused reproducible command is:

```bash
JUPITER_VERIFIED_PREDICTION_PROGRAMS=3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp node --env-file=.env.local --import tsx scripts/day4-order-review.ts
```

Both Windows and WSL Vercel CLIs reported logged-out status. Automatic approval review rejected starting device login because it can store a persistent credential. The owner action is to run `vercel login` from WSL for the existing EventShield account. Production publication and anonymous route verification remain outstanding. Both runtime execution flags remain disabled. No live signatures, funding, swaps or submissions occurred.
Anonymous local production smoke checks against implementation 9ee1140 returned HTTP 200 for /, /api/execution, /api/workspace?view=reference and /api/jupiter?view=status. The execution endpoint reported configured=false and authorizationAvailable=false. Jupiter returned trading_active=true. These checks exercised the WSL production build on loopback. Public production access remains unverified.

## Independent market identity and public deployment

### Market identity

The Prediction program stores a 32-character string in Order and Position. For POLY-1339767, MD5 of the literal UTF-8 ID is 9518800d16bfbb6ae89ef8e56185255f. SHA-256 is 104ce6850dab7d95ebd51951776c2b4b79c77e9c179dfbf9d01c426c47f03863. Neither yields the observed key. Across the three rows below, MD5, SHA-256, SHA3-256, SHA-512 and BLAKE2s-256 contained no matching digest substring for the exact ID, its lowercase form or its unprefixed form. This rules out those candidates only. The published API describes marketIdHash as a hashed identifier. No reproducible recipe was established from the program interface, public CLI documentation or client schemas reviewed. [Official Jupiter API schema](https://github.com/jup-ag/docs/blob/main/openapi-spec/prediction/prediction.yaml) · [Official CLI](https://github.com/jup-ag/cli/blob/main/docs/predictions.md)

The production check uses Jupiter’s position-by-address index and finalized Solana accounts. It filters the Prediction program for the Position discriminator and exact length-prefixed market key, decodes the account owner, trader, key and side, and looks up two pre-existing positions belonging to different holders through GET /positions/{pubkey}. Each indexed address, trader, side, market key and human-readable market ID must agree. The requesting trader is excluded. Configured pins can reject a conflict but cannot establish identity by themselves. Public names still depend on Jupiter’s historical index. This is an application verification procedure using official data sources, independent of the current order response.

| Public market ID | Finalized account market key | Position address | Slot |
|---|---|---|---:|
| POLY-1339767 | 16350a28982972e54400a825de66b4d8 | BmNVPtYJzyeTNqffs9wj9SBHoGGU1xp5HaqtKTU5eqh and fBFEQWJ71tZ7FYaXVFdZwCq4JSdv8MUw3Uo99ALNjaX | 477231429 |
| POLY-7512032-1 | 1c26078dd1708bf4b074431204c28710 | AFK9RbENbz5qHyWPF1rttobCtGddsawtLBUnm1P55vAV | 477231011 |
| POLY-7551093-1 | 53270fcb516aa80ee842acc870583321 | BqnQYN1cm2Zrg2bT3Gk8sDuA4JY3WtPZATXHJ83wbYq3 | 477231013 |

The two comparison markets belonged to distinct events and were located through historical trades and holdings. Their finalized keys were decoded directly from RPC account data. The verifier rejects a genuine key identifying a different public market, mismatched account bytes, and duplicate holders. Markets without sufficient independent witnesses remain ineligible.

### Verification

The funded unsigned order DYATZ9cNyW55vcnVptemQEbPenyf7ojBmZZHizrp1Aom passed the routed transaction inspector at slot 477231424 with zero reasons. The diagnostic harness for the full gate calls the application's production POST preparation handler, including suitability, funding, sizing, managed context and signature checks. A successful disabled-mode review returns an informational JSON object containing the message digest, owner, market, order, expiry, simulation slot and spending limit. It contains no signed message or submission credential.

WSL type checking, 70 tests across 27 files, and the production build passed. Sources include src/transactions/market-key.ts, src/transactions/market-key.test.ts, src/transactions/routed-buy.ts, src/app/api/prepare/route.ts, scripts/day4-market-keys.ts and scripts/day4-market-review.ts. The production handler retries the same unsigned wire on a slot mismatch, with a maximum of six inspections and the original equality requirement intact.

### Public release

Authenticated WSL account nooboway linked the clean tracked archive of reviewed revision 769e296 to the existing nooboway/eventshield project. The linked project ID matched prj_PgPEIxyAN8dgK5JRxiKg04v15i95. The build and runtime overrides explicitly set both execution flags to false. The canonical production alias is [EventShield](https://eventshield-eta.vercel.app). Anonymous HTTPS requests returned HTTP 200 for the landing page, /api/execution, /api/jupiter?view=status and /api/workspace?view=reference. The execution endpoint returned configured=false and authorizationAvailable=false. Jupiter returned trading_active=true and the reference endpoint returned price 52167. The market-identity patch is a subsequent revision for review.

### Full production gate result

The complete POST /api/prepare handler subsequently passed for an unsigned funded build at simulation and pre-state slot 477233789. The diagnostic scenario used a hypothetical 0.0015 BTC long, a 27-day horizon, a 5.01 USDC spending limit and an assumed strategy fee of zero. Binance history returned no_prior_touch_verified. Earlier incomplete or stale histories prevented preparation. The successful run returned empty rejection lists for quote, finances and funding, 6.18 contracts, a wallet debit of 5.004090 USDC, custody credit of 5.000268 JupUSD, and no execution approval.

The returned informational envelope was:

```json
{"kind":"diagnostic-only","actionable":false,"messageDigest":"fafbc2271ffba0185dadb47303b580dedb2d867dea01fce8f8e402fa8af80aae","owner":"4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a","network":"solana:mainnet","market":"POLY-1339767","order":"31WBX5avKwZdYYV7TGsUD1Ehdd5mcSbkeQbnBEZz4Qz1","depositMicro":"5004090","expires":1796357408082,"lastValidHeight":"455244809","simulationSlot":477233789}
```

## Stage 4B Step 1 preparation — delegated registration only

**Status.** Ready for unsigned owner inspection. Activation requires separate owner approval and a deployment-specific server secret. Production serves reviewed code 6adc86d at [EventShield](https://eventshield-eta.vercel.app). Vercel confirmed that revision in deployment metadata. Anonymous HTTPS requests returned 200 for /, /api/execution, /api/workspace?view=reference and /api/jupiter?view=status. The two execution flags are false.

The separate [Step 1 mobile site](https://eventshield-step1.vercel.app) serves b3012c6 in project eventshield-step1. Vercel confirmed the project and revision. The landing page, disabled execution status, unsigned registration and read-only recovery routes were tested anonymously. A physical phone and wallet approval dialog have not been tested.

| Proposed mainnet effect | Refreshed evidence |
|---|---|
| Wallet | 4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a |
| Balances | 0.129122533 SOL at slot 477260135 and 10.111997 USDC at slot 477260137 |
| Trader before registration | Absent at slot 477260138 |
| Account creation | 5,360-byte Phoenix trader aKGTNdvaDCU2xRizpvUyK4C4N7a7hU1SJNVmPUmKLaB, PDA index 0, subaccount 0, capacity 128 |
| Rent and fee | 27,879,040 lamports rent plus 10,000 lamports network fee |
| Total wallet debit | **27,889,040 lamports (0.027889040 SOL)**. USDC movement zero. Expected remaining SOL 0.101233493 |
| Unsigned simulation | Slot 477260424, verified. Phoenix RegisterTrader and SetTraderCapability, final flags 62 |
| Required signers | Wallet as fee payer and Phoenix delegated onboarder EzkM8YbCkBLaCqX2cdxtMyxfTLpKui3mWQWnhe5w2P4Z |

The server checks both instruction layouts against the installed SDK or pinned grant, decodes authority and indices from simulated state, checks the same-slot account effects and exact payer expenditure, and checks scope both at ticket issuance and redemption. The restriction requires the isolated production domain, designated wallet, trader, delegated signer, exact rent, fee, flags, context and onboarding intent. Other wallets and actions fail the server check. The grant targets limit orders, market orders, risk-increasing and risk-reducing trades, deposits and withdrawals. Registration grants capabilities only. Deposit and all other financial instructions are excluded.

The wallet path verifies the approved message and Ed25519 payer signature, persists the payer signature before transport, and leaves the Phoenix signature slot empty. Submission verifies the envelope, digest, wallet signature and block height, then directs only the verified registration context to Phoenix for co-signing. The payer signature remains the transaction identifier after co-signing. Unknown responses retain that identifier and the trader address. Actual Phoenix acceptance and confirmation await separately authorized execution.

The Jupiter buy handler binds depositMicro to the full approved base-unit amount and includes simulated walletDebitMicro in the authenticated effects. For the accepted Day 4A example these were both 5004090. The message digest also binds the actual transaction. Step 1 disallows all Jupiter tickets.

**Owner rehearsal now.** Open the Step 1 URL inside Phantom, connect the designated wallet, select Activity → Inspect Phoenix collateral or closure → Register trader → Inspect unsigned transaction. Compare the total, account, two signers and capabilities against this report. Stop after inspection.

**Environment.** The isolated project has persisted EVENTSHIELD_EXECUTION_SCOPE=phoenix-registration-step1, EVENTSHIELD_LIVE_EXECUTION_ENABLED=false and NEXT_PUBLIC_LIVE_EXECUTION_ENABLED=false. Its HELIUS_RPC_URL configuration slot uses the public mainnet RPC URL. Existing provider credentials are preserved. Vercel exposes its system project domain. EVENTSHIELD_APPROVAL_SECRET is absent. Automatic approval review declined creating and storing a new persistent credential without explicit owner authorization. The required value is 32 cryptographically random bytes encoded in standard base64, stored as a sensitive server-only Production variable on eventshield-step1. Do not share the value in chat. After explicit owner activation approval, provision the secret, change both flags only on eventshield-step1, redeploy that project, and refresh registration inspection. A changed expenditure or capability grant requires review. Disable both flags and redeploy the isolated project after the single step.

**Recovery.** In the same wallet browser and site origin, reopen Activity → Execution receipts → Check chain and keeper. An unknown outcome requires checking the saved payer signature and designated trader account before any retry. A successful registration requires confirmed or finalized status, the designated authority and expected flags 62. The read-only pre-registration recovery check returned unknown confirmation, null capability flags and both collateral permissions false. Preserve local storage and the original receipt. If the browser has lost storage, inspect the original signature and trader account directly before proceeding.

WSL type checking, all 72 tests in 28 files and the production build passed. Regression tests cover scope at issue and redemption, wrong owner/action/domain/fee, and preservation of the fee-payer signature after an ambiguous partial-signature submission. All signing in tests used synthetic keys. No live wallet signature, Phoenix submission, deposit, purchase, funding or broadcast occurred.


## Standardized wallet connectivity and cross-app mobile signing

### Architecture

EventShield now uses Solana's official React Wallet Adapter stack (`@solana/wallet-adapter-base`, `@solana/wallet-adapter-react`, `@solana/wallet-adapter-react-ui`, `@solana/wallet-adapter-solflare`) alongside `@solana-mobile/wallet-standard-mobile` (Android MWA) and a completed encrypted cross-app universal-link transport for mobile Safari and Chrome (`src/app/wallet-return.ts`, `src/app/wallet-execution.ts`, `src/app/wallet-provider.tsx`, `src/app/wallet-adapter-bridge.ts`).

- Removed redundant direct dependencies on `@wallet-standard/app` and `@solflare-wallet/sdk` (now managed through Wallet Adapter).
- Preserved `@solana/web3.js` 1.x (`1.99.0`), v0 `VersionedTransaction` handling, partial-signature preservation, Ed25519 verification, pre-broadcast `'signed'` receipt persistence, and server-side `/api/execution` gates.
- Completed Phantom and Solflare cross-app `signTransaction` universal-link round trips (`/ul/v1/signTransaction`) with NaCl box encryption, one-time state replay protection, 30-minute session TTL, 120-second request expiry, origin binding, account-switch invalidation, cancellation handling, and shared `completeSignedIntent` cryptographic verification.
- Legacy-only or non-signing adapters are surfaced as `Read-only` and blocked from transaction authorization.

### Wallet and browser capability matrix

| Environment | Phantom | Solflare | Signing transport | v0 & partial signatures |
|---|---|---|---|---|
| Desktop Chrome / Brave / Firefox (extension) | Wallet Standard via Wallet Adapter | Wallet Standard / Solflare Adapter | In-page `signTransaction` | Supported |
| iOS / Android Phantom in-app browser | Wallet Standard via Wallet Adapter | N/A | In-page `signTransaction` | Supported |
| iOS / Android Solflare in-app browser | N/A | Solflare Wallet Adapter (`SolflareApp`) | In-page `signTransaction` | Supported |
| Android Chrome (MWA) | Wallet Standard MWA | Wallet Standard MWA | In-page MWA `signTransaction` | Supported |
| iOS Safari / Mobile Chrome (cross-app) | Encrypted `/ul/v1/connect` + `/ul/v1/signTransaction` | Encrypted `/ul/v1/connect` + `/ul/v1/signTransaction` | Cross-app encrypted universal link (returns to original browser) | Supported (base58 serialized `VersionedTransaction`) |
| Fallback (mobile) | Explicit "Open in Phantom" link | Explicit "Open in Solflare" link | Wallet in-app browser | Supported |

### Verification

- `npm run typecheck` (`tsc --noEmit`): passed.
- `npm test` (`vitest run`): 30 test files, 82 tests passed (including 7 new regression tests covering Wallet Adapter capability detection, v0/partial-signature preservation, legacy-only rejection, and Phantom/Solflare cross-app `signTransaction` round trips, replay/expiry/account-switch/tampering rejection, and receipt persistence).
- `npm run build` (`next build --webpack`): passed cleanly in WSL.
- Physical iPhone verification remains pending owner testing after deployment.

### iOS cross-browser callback recovery and WalletConnect session transport

- **Physical iPhone finding:** When EventShield is opened in a non-default iOS browser (e.g., Safari while Chrome is the system default browser), Phantom and Solflare HTTPS `redirect_link` callbacks are routed by iOS to the system default browser. No web application or SDK can officially force iOS to reopen a specific non-default browser via an HTTPS redirect.
- **Reown AppKit / WalletConnect evaluation:**
  - `@walletconnect/solana-adapter@0.0.9` (which wraps `@reown/appkit/core` + `@walletconnect/universal-provider`) was verified directly against its implementation: it declares `supportedTransactionVersions = new Set(['legacy', 0])`, serializes `VersionedTransaction` as base64 preserving pre-existing signatures, and uses sign-only `solana_signTransaction` over WebSocket relay.
  - **Solflare** and other WalletConnect-enabled Solana wallets can connect and sign over a persistent WalletConnect relay session (remaining in the originating Safari session) once a free Reown Cloud `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is configured.
  - **Phantom mobile** does not support WalletConnect v2 relay sessions; for non-default iOS browsers, Phantom's in-app wallet browser remains the reliable zero-redirect fallback.
- **Implemented hardening:**
  - Integrated `WalletConnectWalletAdapter` directly into `EventShieldWalletProvider` (activated automatically when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` or `NEXT_PUBLIC_REOWN_PROJECT_ID` is configured), bridged through the exact same `adapterToExecutionWallet` → `authorizeIntent` → `/api/execution` security pipeline.
  - Added structured `WalletReturnError` classification (`cross_browser_context`, `replayed`, `expired`, `cancelled`, `account_mismatch`, `invalid_response`) in `src/app/wallet-return.ts` so cross-browser callbacks fail safely without submitting transactions or corrupting originating-browser state, and surface one-tap Phantom/Solflare in-app browser recovery links.
  - Added `visibilitychange` / `pageshow` recovery in `src/app/wallet-provider.tsx` so switching back manually to the originating browser exits the pending spinner cleanly and preserves pending receipts.
  - Promoted "Open in Phantom browser" and "Open in Solflare browser" as clearly labeled first-class options in the mobile wallet modal.
  - Verified with `npm run typecheck`, `npm test` (30 files, 84 tests passing), and `npm run build`.

### Initiating-browser encrypted callback relay & state machine hardening

- **Removed WalletConnect:** Uninstalled `@walletconnect/solana-adapter`, `@solana/wallet-adapter-react-ui`, and redundant `@solana-mobile/wallet-standard-mobile` (213 packages removed, 0 high-severity audit vulnerabilities, exact versions pinned in `package.json`).
- **Single wallet state machine (`src/wallet/machine.ts` + `src/app/wallet-provider.tsx`):** Clean `idle → selecting → connecting → connected | error` reducer, installed-only `autoConnect`, proper `select`/`connect` lifecycle, cancellation/timeout rejection of late adapter resolves, and hydration-safe mounting (0 hydration errors).
- **Browser-agnostic initiating-browser encrypted callback relay (`src/wallet/relay-store.ts`, `/api/wallet-relay`, `/wallet-callback`):**
  - Uses free-tier Upstash Redis REST API (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, or Vercel `KV_REST_API_URL` + `KV_REST_API_TOKEN`) solely for 120-second encrypted callback delivery.
  - Enforces unpredictable 32-byte `requestId`, SHA-256 `claimHash` session binding, strict same-origin checks, per-IP rate limits (30 req/min), atomic `GETDEL` one-time consumption, replay rejection, and zero logging of callback payloads.
  - Decryption keys (`dappSecretKey`) and session state remain exclusively in the initiating browser. Whichever browser receives the HTTPS callback acts solely as a delivery intermediary and never establishes a session or authorizes a transaction.
- **After-connect UX & receipt recovery:** Added `GET /api/workspace?view=balances` (SOL + USDC balances), automatic BTC position selection, meaningful empty states with direct links to Phoenix registration inspection or simulation, pending-signature banner in Activity, and `'abandoned'` receipt state for explicit wallet cancellations (allowing safe retries without weakening signed/unknown/submitted duplicate guards).
- **Verification (browser emulation & synthetic keys — physical iPhone verification pending owner testing):**
  - `npm run typecheck`: passed.
  - `npm test`: **32 test files, 89 tests passed**.
  - `npm run build`: passed cleanly in 13.4s with zero warnings.
  - Real Chromium Playwright E2E (`scripts/wallet-e2e.mjs`) against production `next start`: passed both Desktop Wallet Standard flow (0 hydration errors) and Two-Isolated-Browser-Context encrypted relay flow + intermediary-only invariant + replay rejection.
