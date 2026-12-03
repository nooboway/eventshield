# EventShield Day 4 funded preflight

**Recommendation. Keep execution disabled.** Helius simulated an actual funded Jupiter build and Phoenix registration without signatures. Jupiter authorization remains blocked by unresolved custody, signer and swap effects. Phoenix collateral deposit failed simulation. OrbitFlare was absent from the WSL environment loaded by the application. The budget cannot yet be certified.

## Providers and deployment

Branch feat/day4-mainnet-validation starts at accepted Day 3 commit 0725e68. ec4ad4a adds server-side OrbitFlare configuration, with Helius first and legacy sponsored RPC last for reads and simulations. Every selected endpoint must return the mainnet genesis hash. The submission configuration continues to use Helius. 9c85eb2 adds the funded Jupiter diagnostic and b46d664 reports method-specific results. Credentials were preserved. No production settings were changed. The previously verified authenticated Day 3 preview reported execution disabled and anonymous access required Vercel authentication. Day 4 deployment and anonymous judge access were not verified. Physical Phantom and Solflare signing capability remains unverified. The server-only approval secret still requires the same securely generated 32-byte base64 key across instances, for a separately authorized live deployment.

Helius verified mainnet identity, confirmed slot (477099393), account information, SOL balance, parsed SPL token accounts, recent blockhash, fee estimation (5,000 lamports), rent (1,488,440 lamports for 165 bytes), signature-status retrieval (null for the diagnostic identifier), v0 lookup resolution and unsigned simulation with both inner instructions and writable post-state. The deliberate primary operation failure reached legacy fallback, whose check failed. Successful failover and provider comparison remain pending because the WSL checkout's .env.local did not supply ORBITFLARE_RPC_URL. No inference about the sponsored service’s capabilities follows from that absence.

## Observed funds and positions

The designated wallet 4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a held 129,122,533 lamports (0.129122533 SOL) and 10.111997 USDC. Confirmed observations were at slots 477099395 and 477099394 respectively. The initialized 165-byte USDC account DEexxBBEP1NMUNPVftbwgF869SF9JJH6PKsSDDZqX75e reported the designated wallet as owner and the mainnet USDC mint. At Phoenix's $66.42 SOL ask the liquid balances were worth approximately $18.69, leaving approximately $1.31 against a $20 mark-to-market ceiling. That valuation does not establish historical funding cost or permission to add funds. Phoenix reported zero trader subaccounts. Jupiter returned no positions.

## Live market and unsigned Jupiter evidence

The $55K downside market POLY-701501 was closed. The $100K upside POLY-701496 and $50K downside POLY-1339767 were open. Eligibility and suitable position size remain unverified. The $50K YES build was a diagnostic, with no intended live trade. Jupiter returned a v0 transaction for a five-USDC deposit with 5.74 quoted contracts and 0.104900 USD estimated fees. Order 14Z8Nw49pMcj81EoaaVc8Ti8VXUzFW8vEnQ9p7LZWKe7 references position 888Y4Ua4crY8cWzuLFJkjX52r7sguMavFDLv3fZ4SrKE. The response uses userPubkey and the transaction declares a second required signer, AJooF3xRkSx1PUC5Y9dNZHy9LMHcx5xKhPxj4iW4jepf.

Helius resolved tables 5zhR4AWyy4pj9G11kaMr2zkCQv2wkujQPonpvEWdH6Sb and 6awx2Pq4uxeHsBcmutEqErz79C4TUg4EQEiBX5T5BVfX. It returned a successful signature-skipping simulation at matching pre/post slot 477099170 and three inner instruction groups. The wallet USDC account decreased by 5,000,000 units. Another USDC account increased by the same amount. Two token account lifecycle changes and a 5,001,250-unit movement in another mint also appeared. Top-level programs included Compute Budget, ATA, Jupiter routing and 3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp. That evidence does not independently prove custody or expected swap and signer relationships. The escrow configuration remains empty. The current immediate-proceeds exit inspector does not authorize a sale that only creates a pending keeper order. Minimum sale quantity, actual proceeds and recovery timing still require verification.

## Phoenix and exit costs

Helius successfully simulated registration, creating the 5,360-byte trader account at 27,879,040 lamports. Wallet debit was 27,884,040 lamports including the 5,000-lamport fee. The combined registration and 1 USDC deposit simulation failed at index 3 with Custom 16385. The deposit root cause and cost remain unresolved. No registered trader or BTC position exists against which to build an actual withdrawal or reduce-only close. The existing SDK paths support unsigned inspection after eligibility is established.

Queue slot 477099270 had zero queued quote lots, remaining budget 1,999,798,252,522 quote lots, withdrawal fee 500,000 and enqueuing fee 500,000 in native units. Confirm the deployed lot conversion and applicability before using them in a USD cost estimate. Neither queue timing nor a registration-rent refund should be budgeted as available cash. At the observed SOL ask, registration plus its fee was about $1.85. A $5 prediction deposit leaves 5.111997 USDC before collateral and recovery costs. Preserve the present SOL and USDC allocation while those costs are unresolved. No additional funding amount, required reserve, suitable first real transaction, or maximum safe capital at risk beyond the $20 testing ceiling is established. Capital actually put at risk by this run was zero.

## Reproduction

From the WSL checkout with both execution flags false and credentials in its own .env.local:

```bash
cd ~/eventshield-day1
git switch feat/day4-mainnet-validation
npm run typecheck
npm test
npm run build
node --env-file=.env.local --import tsx scripts/day4-preflight.ts
DAY4_TEST_WALLET_PUBKEY=4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a node --env-file=.env.local --import tsx scripts/day4-wallet-read.ts
```

Type checking, the full test command and WSL production build passed. No signature, broadcast, swap, deposit or additional funding took place.


## Blocker investigation

### OrbitFlare and WSL evidence

The owner confirmed a sponsored Frankfurt mainnet allocation with API-key-only authentication and a 50 requests/second allowance. The owner’s WSL results passed mainnet, connectivity and controlled Helius-to-OrbitFlare failover. Both providers reproduced the same Phoenix registration account sizes and financial effects and the same deposit error. OrbitFlare resolved both Jupiter lookup tables and simulated the funded build when Helius inspection was unavailable. The owner’s later build quoted 6.55 contracts, following an earlier 6.17-contract quote. The latest holdings request failed, so Jupiter holdings are unavailable for that observation.

The targeted repeat of OrbitFlare getTokenAccountsByOwner using the USDC mint filter and confirmed jsonParsed encoding returned one token account and no RPC error. The earlier generic Method failed output did not retain the raw RPC error. There is no evidence of a persistent method restriction. Helius stays primary and OrbitFlare stays available as fallback.

### Phoenix error 0x4001

The independent Helius simulation captured the complete program log array. RegisterTrader, ATA creation and Ember deposit completed within simulation. Instruction 3 entered DepositFunds, made the simulated token transfer and failed at the trader capability check:

```text
Program log: Capability DepositCollateral, trader flags TraderCapabilityFlags { bits: 0x00000006, capabilities: CAN_PLACE_LIMIT | CAN_PLACE_MARKET }
Program log: Ensure selected trader capability failed: Trader(CapabilityDenied)
Program log: DepositFunds: failed to deposit collateral
Program log: TraderCapabilityDenied: Trader is not permitted to perform this action
```

Rise 0.11.1 maps decimal 16385 to TraderCapabilityDenied and defines the deposit bit as 16. Its referral status code checks that bit to distinguish registered and activated traders. This is a wallet capability prerequisite. The failed transaction does not persist the simulated intermediate transfer. Phoenix inspection now exposes full logs and surfaces the missing capability. A venue-supported activation or permission grant for this wallet still needs verification. Separate registration alone does not establish deposit eligibility.

### Jupiter routing and custody

An independent 5 USDC build quoted 6.42 contracts (6,420,000 microcontracts). Its execution object contained endpoint and context. The required extra signer remains unidentified. A successful simulation with signature verification disabled cannot establish who supplies its signature or whether direct RPC submission is supported. Preserve the original venue context and keep authorization blocked until that role is independently verified.

The parsed CPI trace sent 5,000,000 USDC units from the wallet’s USDC account to a route account. The routing instruction sent 5,001,717 JupUSD units to a new wallet-owned account. CreateOrder2 created a 204-byte position and a 397-byte order under program 3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp. The ATA CPI used the order public key Gz8ywx44SJtza48hxQWnYYqocExEfxFrgjnyx4AQPZcD as token authority for JupUSD ATA NyKsdmZ1BoDCS2LFRVsUoqfBMD3LkWCG5jh5FrkQtiV, matching orderAtaPubkey in the build. The order instruction transferred 4,996,715 JupUSD units into it, leaving a difference of 5,002 JupUSD units in the observed route flow. The quote separately reported 4,879,200 micro-USD in new size and 109,294 micro-USD in estimated venue/total fees. Those sum to 4,988,494 micro-USD, 8,221 below orderCostUsd. Treat that difference as unreconciled. System CPIs funded four accounts with 7,330,440 lamports total, apart from network and priority fees.

The USDC recipient is a routing destination. The order-owned JupUSD ATA is the simulated custody account. The current approval policy requires stronger protocol and signer evidence and does not authorize this build. The allowlist remains empty. A funded keeper sale and pending-order proceeds reconciliation are still unverified. Phoenix closure requires a position and the withdrawal reserve cannot be certified while the deposit capability is unresolved.

## Delegated Phoenix onboarding

The official builder example documents build-register-ixs as instruction construction. The fee payer signs a v0 message, and Phoenix adds its onboarder signature after validating the signed request at the separate send endpoint. The trader authority can be identified by public address alone. The documented referral fallback uses a referral code and trader signature. [Builder example](https://github.com/Ellipsis-Labs/rise-public/blob/master/ts/examples/10-builder-onboarding-tx.ts) · [Referral example](https://github.com/Ellipsis-Labs/rise-public/blob/master/ts/examples/09-referral-activation-tx.ts)

The public builder request returned HTTP 200 with the designated wallet as trader authority and fee payer and 128 max positions. The request supplied no credentials, session or referral code. The response contained registration followed by a capability grant with Phoenix onboarder EzkM8YbCkBLaCqX2cdxtMyxfTLpKui3mWQWnhe5w2P4Z as a read-only signer. The unsigned probe used the installed SDK for trader post-state decoding and Ember deposit construction.

Both unsigned simulations succeeded. Delegated registration produced trader flags 62 and explicitly enabled DepositCollateral and WithdrawCollateral. The wallet paid 27,879,040 lamports in simulated rent and 10,000 in quoted fees, for 27,889,040 total. The combined onboarding and 1 USDC deposit also succeeded, with 1,000,000 native quote units credited and 29,377,480 lamports debited including the additional token-account rent. This resolves 0x4001 in simulation. The combined simulation does not establish that Phoenix accepts additional deposit instructions on its delegated submission endpoint. The production Wallet Standard onboarding review and co-signing route remain pending. Stage 4B remains a no-go.

Run the unsigned probe from WSL with both execution flags false:

```bash
DAY4_TEST_WALLET_PUBKEY=4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a node --env-file=.env.local --import tsx scripts/day4-onboarding.ts
```

## Application integration follow-up

The Activity registration action now requests delegated registration, compares the proposed registration with Rise and restricts the capability grant to the exact observed deployment profile. It simulates the transaction, checks the two required signers, rent allocation, payer debit and decoded capability flags, then requests an approval from the existing server gate. Deposit preparation remains separate. The signed-message submission handler supports the distinct Phoenix route and allows only the expected onboarder slot to be absent in that route. Wallet-scoped receipt recovery reads the original signature and independently decodes the funded trader's capability state. Actual Wallet Standard and venue round trips remain unverified. The fixed grant profile intentionally rejects venue address or instruction changes pending review.

A fresh Jupiter unsigned build declared the wallet as its only API requiredSigners entry. The actual v0 message contained two required slots. The wallet slot was empty. AJooF3xRkSx1PUC5Y9dNZHy9LMHcx5xKhPxj4iW4jepf had a valid Ed25519 signature over the exact returned message. The response advertised /api/v1/execute and its context object had a type field. The application now rejects wallet responses that alter existing signature bytes. The signer is pre-signed for this observed build. Its protocol role and the exact production endpoint mapping still require independent confirmation.

The application inspector reports canonical JupUSD ATA derivation, simulated ATA authority and mint, Prediction instruction linkage and order credit versus orderCostUsd. It reads JUPITER_VERIFIED_PREDICTION_PROGRAMS from server configuration, with an empty example default. Order account identity decoding, full route accounting and independent program verification still block approval. No funded Jupiter transaction passed the production gate and no diagnostic review envelope was generated. Keeper-sale reconciliation, funded Phoenix exits, exact reserves and anonymous Day 4 deployment verification remain open.

### Proposed sequential validation after independent review

1. While disabled, validate the production onboarding prepare/recover paths with isolated tests and verify the designated wallet's current balance and account state.
2. Seek separate approval for registration-only Phoenix onboarding once its application inspection and fee checks pass. Reconcile confirmation, trader authority and both collateral capabilities before considering a deposit.
3. Reprice and simulate deposit, reduce-only closure and withdrawal. Resolve the withdrawal fee and queue reserve, and separately review any actual deposit.
4. Require a funded unsigned Jupiter build to pass order identity, custody, signer and route accounting checks and validate the keeper sale and recovery path before requesting any acquisition approval.
5. Reassess the full strategy with actual balances, margin, exit reserves and the $20 ceiling. Any acquisition, perp entry or exit requires its own approval. Stage 4B remains a no-go.

The actual Phoenix application preparation handler returned HTTP 200, simulation error null, capability flags 62, fee 10,000 lamports and no approval with execution disabled. The full suite passed 66 tests in 23 files, including valid/missing/invalid signature classification and rejection of disabled Phoenix delegation before an external request. Type checking passed. The WSL production build passed at e6db1bf. The Windows build encountered an EPERM prerender directory error. The subsequent test-only commit is 13de5ad.
