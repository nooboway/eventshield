# EventShield Day 3 integration closure report

**Review decision.** Both BTC strategies passed controlled execution tests through the application handlers. The deployed server reports execution disabled. The designated wallet remains unfunded. No mainnet transaction was signed or broadcast. The evidence supports independent review of the implementation. Funded execution, withdrawal timing and the sufficiency of the $20 ceiling remain unverified.

## Application lifecycle evidence

The closure patch is on `feat/day3-product-experience`, starting from report commit `8332a06`. Implementation commits are `9847fac`, `d102f21` and `923fe00`. The financial engine, historical verification, portfolio modes and earlier live comparison evidence are preserved. [Previous report and screenshots](https://github.com/nooboway/eventshield/blob/8332a06/docs/day3-product-report.md)

The test calls the production preparation, authorization-status, submission, reconciliation and resized-perp handlers. The wallet uses an ephemeral key to sign serialized fixture messages. Network fetch is forbidden. Venue responses, RPC, account states and the strategy assessment are controlled fixtures. The transport returns the identifier of the signed fixture transaction. [Application lifecycle test](https://github.com/nooboway/eventshield/blob/923fe00/src/product/application-lifecycle.test.ts)

| Case | Assertions that passed |
|---|---|
| Protect Existing Position | A matching owned BTC position and verified escrow produce an approval. An empty allowlist blocks it. The transport observes the signed receipt before submission. Chain confirmation with a partial keeper fill produces no terminal fill. After terminal reconciliation the fixture yields 10 contracts and 50% conditional coverage. |
| Open Protected Position | After the hedge fills, the handler refreshes the account, market and margin. A proposed 0.01 BTC becomes a separately authorized 0.005 BTC order. The two submissions have separate signatures. The second receipt reconciles with confirmed chain status and a 50-lot position. |
| Recovery | Reopening the wallet-scoped store recovers the original receipt. A fresh message digest for the same unresolved strategy leg is rejected. Reconciliation reads do not resubmit. Reload is simulated by reopening storage, without driving a physical wallet or refreshing a browser tab. |
| Declined second leg | The wallet declines the Phoenix signature. Only the hedge was submitted. The event holding remains visible. A subsequent claimable fixture can obtain an independent redemption approval for five USDC. No automatic unwind occurs. |

The full suite passed **64 tests in 21 files**. Type checking and the Next.js production build passed. Other tests cover changed messages, storage failures, account changes, incompatible signing methods, unresolved lookup tables, inconsistent simulation slots, wrong token movements, expired approvals and envelope tampering. These runs provide synthetic execution evidence. They do not establish keeper fill latency, sale proceeds or settlement in a funded account.

## Escrow and approval controls

The prepare route checks the current position or proposed exposure, refreshed suitability, build metadata, digest, blockhash, signer set, microcontract quantity, USDC funding and estimated fee reserve. It rejects excessive quoted net exposure. The SOL reserve calculation budgets two further network fees and one standard token account. It is a planning floor and does not price a full Phoenix withdrawal or a future market exit.

`JUPITER_VERIFIED_ESCROW_AUTHORITIES=` remains empty in the repository. Each configured authority must first be established independently. During inspection the recipient’s token account must have the expected authority and mint. The order and custody accounts must be owned by the invoked executable program. The resolved parent instruction must reference the order, authority and recipient. A parsed inner checked transfer must match the wallet’s debited account, destination, mint and amount. Incomplete or incompatible evidence remains blocked. Adding a verified authority needs a server configuration update. A protocol variant with different account or instruction semantics may require additional inspection support. [Escrow inspector](https://github.com/nooboway/eventshield/blob/923fe00/src/transactions/escrow.ts)

`EVENTSHIELD_APPROVAL_SECRET=` is server-only. Provision the same cryptographically random 32-byte key, encoded in standard base64, on every instance of a deployment. Generate it with `openssl rand -base64 32` when separately authorized to configure a live deployment. There is no fallback key. Format and diversity checks reject missing, malformed and obviously weak keys. Generation with a secure random source remains an operator responsibility.

AES-256-GCM envelopes bind the deployment, wallet, mainnet, transaction digest, venue, action, order, execution context, expected financial effects and expiry. A fresh server module verified an intact envelope and rejected tampered and expired envelopes. Review credentials travel in an authorization header for status checks. Submission rechecks the server gate, message and signatures. [Envelope implementation and tests](https://github.com/nooboway/eventshield/blob/923fe00/src/transactions/envelope.test.ts)

Receipt persistence and browser locks protect same-browser attempts where supported. Consumed reviews are tracked per server process. A valid envelope provides no global single-use guarantee across server instances. A different device, cleared storage or concurrent server instances are outside the local duplicate guard. Unresolved replacement attempts stay blocked in the original store. The application does not automatically release them based on an ambiguous response.

## Phoenix registration, collateral and withdrawal

Activity exposes unsigned registration, deposit, reduce-only BTC closure and withdrawal inspection. The route uses Rise 0.11.1 instruction builders and compiles ordered instructions from the SDK. Withdrawals check available withdrawable quote collateral. Registration and deposit were exercised through the locally built production route using the designated wallet. [Phoenix inspection route](https://github.com/nooboway/eventshield/blob/923fe00/src/app/api/phoenix-inspection/route.ts)

| Actual request | Actual result |
|---|---|
| Register | HTTP 200, registration instruction, 5,000 lamport fee quote, unsigned simulation returned AccountNotFound. |
| Deposit 1 USDC | HTTP 200. SDK sequence was register trader, create Phoenix ATA, Ember deposit, deposit funds. Fee quote was 5,000 lamports. Unsigned simulation returned AccountNotFound. |
| Withdraw 1 USDC | HTTP 400, Insufficient verified withdrawable collateral. |
| Reduce BTC | HTTP 400, Open BTC position required. |

The SDK withdrawal flow includes Phoenix ATA preparation, token approval, USDC ATA preparation, withdraw funds and Ember withdrawal. The withdraw-funds accounts include trader authority and trader account, mint, perp asset map, destination token account, global vault, withdraw queue, global trader index and active trader buffer. A reduce-only trade changes perp exposure. Withdrawal separately depends on margin eligibility, the exchange’s withdrawal valuation and available queue capacity. The Day 1 snapshot contained upnlForWithdrawalsBps values of 7000. Using full unrealized profit as immediately withdrawable would overstate available collateral.

At confirmed slot 476841303 the deployed Rise program owned queue `3c3NTwpg7yW91FxijkHBXwVH1xUifun3Z8TC5eW5Si3K`. Its SDK-decoded header reported zero queued amount, maximum budget 2000000000000, remaining budget 1999999997296, replenishment 450000000 per slot, withdrawal fee 500000 and enqueuing fee 500000, in native quote-lot fields. Queue conditions can change between inspection and processing. Whether a particular withdrawal incurs both fees, its completion time and a trader-account close that returns registration rent were not demonstrated.

## Wallet-specific funding assessment

Wallet `4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a` held **zero lamports** at slot 476841293 and **zero USDC token accounts** at slot 476841294. Phoenix reported zero subaccounts. Its writable registration account was absent at slot 476841302. The RPC rent quotes were 1,488,440 lamports for 165 bytes and 27,879,040 lamports for 5,360 bytes. The second figure remains a size-specific sample. The first combined probe failed with a generic account-inspection error. A separate queue read and the repeated combined probe succeeded.

The $5 minimum event purchase, initialization rent, perp collateral, venue and network fees, potential queue charges and an exit reserve must fit within $20. The wallet’s zero balances cannot support a successful funded simulation. The previously observed rent samples and base fees do not establish the all-in minimum. No rent refund, immediate withdrawal or event payout is counted as available margin.

## Deployment and judge access

Vercel reported success for application commit `923fe00`. The authenticated branch preview returned `{"configured":false,"authorizationAvailable":false}`. An anonymous request returned HTTP 302. The current branch URL requires Vercel authentication. [Branch preview](https://eventshield-git-feat-day3-product-experience-nooboway.vercel.app/) · [Deployment record](https://vercel.com/nooboway/eventshield/4R7bzgf3uTK6h2s5WRMBaxxNy4CW)

For anonymous judge access, deploy the reviewed branch to Production and use an up-to-date production domain excluded from authentication under the project’s Deployment Protection settings. Alternatively, explicitly disable Vercel Authentication for the intended public environment in Project Settings → Deployment Protection. Verify the landing page and read-only APIs in a signed-out browser before sharing the URL. Production was not promoted and project access settings were not changed. [Vercel deployment protection](https://vercel.com/docs/deployment-protection)

## Reproduction and remaining limits

From WSL with the existing server credentials in .env.local:

```bash
cd ~/eventshield-day1
git switch feat/day3-product-experience
npm ci
npm run typecheck
npm test -- src/product/application-lifecycle.test.ts
npm test
npm run build
DAY4_TEST_WALLET_PUBKEY=4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a node --env-file=.env.local --import tsx scripts/day4-wallet-read.ts
npx next start --hostname 127.0.0.1 --port 3086
```

From a second WSL terminal, inspect the disabled gate and an unsigned Phoenix registration:

```bash
curl -sS http://localhost:3086/api/execution
curl -sS -H 'Origin: http://localhost:3086' -H 'Content-Type: application/json' \
  -d '{"owner":"4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a","action":"register"}' \
  http://localhost:3086/api/phoenix-inspection
```

History lookup is bounded to 2,000 rows. Multi-fill attribution requires distinct event identifiers and corroborating held quantity and cost basis. Ambiguous cumulative records remain unresolved. Sale and redemption authorization support verified immediate proceeds and position removal. A keeper sale that establishes only a pending order, an unrecognized CPI layout or a newly created order whose ownership cannot be independently established remains inspection-only. Realized combined PnL, physical-phone signing, funded Phoenix collateral transitions and funded Jupiter builds remain unverified. The initial production inspection probe using a numeric loopback origin returned HTTP 403. The documented localhost origin succeeded.

Keep EVENTSHIELD_LIVE_EXECUTION_ENABLED=false and NEXT_PUBLIC_LIVE_EXECUTION_ENABLED=false. A separately approved Day 4 dry run should first inspect actual funded builds and exits with execution still disabled, establish escrow provenance, reprice rent and reserve, and check the $20 ceiling. Any subsequent real signature or broadcast requires independent approval.
