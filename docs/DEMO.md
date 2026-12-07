# EventShield — Reproducible Hackathon Demo Guide

> **Verified Preview URL:** https://eventshield-step1.vercel.app  
> **Verified Commit SHA:** `cf3735f37f038d272172bfe4ad3612d796a7a761` (`feat/journey-simplification`)  
> **Execution Posture:** Read-only & simulation mode (`EVENTSHIELD_LIVE_EXECUTION_ENABLED=false`, `NEXT_PUBLIC_LIVE_EXECUTION_ENABLED=false`). No funds are spent, no orders are submitted, and no financial signatures are requested.

---

## 1. Complete Wallet-Free Live Walkthrough (3 Minutes)

A judge can reproduce the full EventShield experience on desktop or mobile **without connecting a wallet**.

### Step 1 — Define a Position & Adverse Scenario
1. Open **https://eventshield-step1.vercel.app**.
2. Confirm the status chips show **`Live Solana mainnet data`** and **`Read-only · Live execution disabled`**.
3. Click **`Start with a sample position →`**.
4. In **Stage 1 — Your position**, confirm:
   - Status chips clearly label **`Simulated position`** and **`Live Phoenix BTC price`** (pulled live from Phoenix Perpetuals via `@ellipsis-labs/rise`).
   - Default position is `0.1 BTC` Long.
   - Under **What price move worries you?**, test adjusting the adverse move presets (`−8%`, `−10%`, `−20%`) and observe the live modeled dollar loss update immediately.
5. Click **`Find protection options →`**.

### Step 2 — Discover Real Jupiter Markets & Separation of Unverified Markets
1. In **Stage 2 — Protection options**, notice:
   - Your active position and modeled loss remain pinned in the dark-teal summary bar (**Edit position** lets you jump back without losing state).
   - Under **Direct BTC hedge candidates (Downside)**, EventShield lists live open Jupiter BTC/USDT price-threshold markets (for example, **`BTC drops to or below $40,000.00`**, `POLY-1339768`) with human-readable trigger conditions, relevance, and indicative buy prices—explicitly badged **`Suitability check runs next`** until Stage 3 verifies them.
   - Scroll to the bottom and expand **`Other open Jupiter markets to explore`** to confirm non-price catalyst markets (e.g., `POLY-7559110`) are strictly isolated under **`Research only — not a verified hedge`**.
2. Click **`Evaluate this hedge →`** on **`BTC drops to or below $40,000.00`** (`POLY-1339768`).

### Step 3 — Live Suitability Verification, Sizing & Completed Summary
1. In **Stage 3 — Your protection plan**, wait 1–2 seconds for live server verification:
   - Confirm the badge updates to **`Verified direct hedge · Live indicative book`** (verifying contiguous live Binance `BTCUSDT` 1-minute candles show `no_prior_touch_verified` and live Jupiter order-book depth is present).
   - If your Stage 1 adverse price is above `$40,000`, click the 1-click **`Set scenario to $40,000.00`** helper banner so the adverse scenario aligns with the contract's payout threshold.
2. Toggle between **`I have a protection budget`** and **`I want to cover part of my potential loss`**, and move the slider:
   - Observe **Estimated protection cost**, **Requested protection** vs. **Actual attainable protection**, unused budget, visible order-book depth ceiling, and the 3 outcome cards (**Loss without protection**, **Loss if prediction pays**, **Loss if prediction does not pay**).
3. Click **`Review my protection plan →`**.
4. In **Your protection plan summary**, confirm:
   - All figures (cost, contracts, requested vs. attainable offset, and outcomes) match Stage 3 exactly.
   - The **`Future workflow preview · Not enabled`** section (**What happens when live execution is enabled?**) clearly states that no funds were spent and no transaction was signed.
   - Click **`← Edit protection plan`** or use browser Back/Forward to verify all inputs remain intact.
5. Click **`About EventShield & the Build`** in the footer to view `/about`.

---

## 2. Demonstrating Suitability Rejection (Live & Fixture Proof)

### Live `$5` Minimum Overhedge Rejection (No Mock Required)
1. From Stage 3 (on live market `POLY-1339768`), click **`Edit position`**.
2. Change **Position size (BTC)** from `0.1` to `0.0005` (`~$24` notional, `~$3.80` modeled loss at `$40,000`).
3. Click **`Find protection options →`** and click **`Evaluate this hedge →`** on **`BTC drops to or below $40,000.00`** (`POLY-1339768`).
4. Observe the amber warning **`Minimum acquisition exceeds requested protection`** and **`Unsuitable — not a verified hedge`** (Jupiter's `$5` minimum order would overhedge a tiny position by `>180%`, so EventShield refuses to certify it as suitable).

### Historical Prior-Touch & Empty/Stale Book Rejections
- Already-closed / triggered markets (such as `POLY-701502 ↓ 45,000`) are filtered out of Stage 2 automatically and fail closed if queried directly.
- Deterministic unit tests (`src/risk/resolution.test.ts`, `src/product/history.test.ts`, `src/risk/engine.test.ts`) and controlled Playwright fixtures (`scripts/guided-portfolio.cjs`) verify fail-closed rejection for `prior_touch_verified`, `Observation history unknown`, `No positive ask`, and `Stale or unknown book`.

---

## 3. Optional Read-Only Wallet & On-Chain Position Inspection

### Option A — Public On-Chain Trader Inspection (No Wallet Required)
1. On the homepage, click **`Or inspect a public Phoenix trader address`** (or select **Inspect trader** in Stage 1).
2. Click **`Use public example`** (`BJsbrDPdpxvzP35TYJ7gmrcumqxVSqwDeEb4Gg3aV4Ax`).
3. Confirm live on-chain Phoenix subaccounts and positions load at a verified Solana slot (including a real BTC position in Subaccount 0) clearly badged **`Observed wallet position`**.

### Option B — Connect Phantom or Solflare (Read-Only)
1. Click **`Connect Wallet`** (or **`Use my actual position`** on the homepage) and connect Phantom or Solflare (desktop extension or mobile Universal Link).
2. Confirm EventShield displays:
   - Real on-chain SOL, USDC, SPL, and Token-2022 balances with expandable authentic mint addresses (marking tokens without verified quotes honestly as **`Price unavailable`**).
   - Separate Phoenix perpetual positions (or, if none exist, a clear empty state with **`Start a manual what-if position →`** and zero fabricated positions).
   - Separate Jupiter prediction positions in **`Wallet & activity`**.
3. Verify `/api/execution` returns `{"configured":false,"authorizationAvailable":false}` and `/api/wallet-relay` returns `{"configured":true}`.

---

## 4. Fallback Demonstration (Simulated Practice Contracts)

If live Jupiter markets or upstream RPC endpoints are temporarily unavailable during judging—or when evaluating **ETH** or **SOL** (where verified direct Jupiter hedges are intentionally deferred):

1. In **Stage 1**, choose **BTC**, **ETH**, or **SOL** and click **`Find protection options →`**.
2. Scroll to **`Or practice with a simulated BTC contract`** (or **`Simulated ETH/SOL practice contracts`**), clearly badged **`Simulated practice · Not a live market`**.
3. Click **`Practice with this contract →`** to run the exact same deterministic `BigInt` sizing engine, budget vs. loss-offset slider, 3-outcome comparison, and completed simulation summary using transparently labelled simulated depth (`1,200` contracts at `$0.25` or `150` contracts at `$0.12`).

---

## 5. Local Reproducibility Commands

```bash
git clone https://github.com/nooboway/eventshield.git
cd eventshield
git checkout feat/journey-simplification
npm install
npm run typecheck
npm test
npm run build
```
