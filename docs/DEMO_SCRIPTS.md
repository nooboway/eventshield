# EventShield: Demo & Technical Walkthrough Scripts

> **Honesty rule:** Always distinguish clearly between live read-only mainnet data, hypothetical risk simulation, unsigned transaction inspection, and disabled live execution. Never claim EventShield has executed live mainnet trades.

---

## Part 1: Three-Minute Pitch Video Script (3:00)

### 0:00 – 0:25 | Hook & Problem
- **Visual:** Start screen (`https://eventshield-eta.vercel.app`) showing *"Stay in your trade. Hedge against the event, not your conviction."* and the 5-step overview.
- **Narration:** "If you hold a BTC long on Phoenix perpetuals and worry about a sharp drop to $40,000, you usually have two bad options: close your position and give up your conviction, or sit through the drawdown unhedged. EventShield gives Solana traders a third option: evaluate whether a Jupiter prediction contract can offset part of that loss, before risking a single dollar."

### 0:25 – 1:15 | Beginner Guided Walkthrough (Wallet-Free, Live Prices)
- **Visual:** Click **Try a sample trade →**. Show live Phoenix BTC midpoint loading, switch briefly to **ETH** or **SOL** to show live multi-asset risk simulation with its clear BTC-only verified-hedge notice, then switch back to **BTC** long, `0.1 BTC`, `−8%` adverse move.
- **Narration:** "Anyone can start without a wallet. EventShield pulls live Phoenix prices for BTC, ETH, and SOL to model your exact notional exposure and adverse-scenario loss. For ETH and SOL, we support live-priced risk simulation and label our boundaries honestly; for BTC, we connect directly to live Jupiter Prediction Markets."

### 1:15 – 2:00 | Intuitive Protection Sizing & Honest Outcomes
- **Visual:** Click **Step 3: Explore protection →**, select a candidate contract, toggle between **"I have a protection budget."** and **"I want to cover part of my potential loss."**, move the slider, and highlight **Requested vs. Actual attainable protection**, **Unprotected vs. If prediction wins vs. If prediction does not pay**, and mobile-friendly scenario cards.
- **Narration:** "Beginners don't think in basis points. They ask either 'How much am I willing to spend?' or 'How much of my loss do I want to cover?' EventShield sizes both ways against real order-book depth and venue minimums, showing exact hedge cost, unused budget, net payout, and what happens if the event never pays, while making clear that event payouts arrive at settlement and never prevent perp liquidation."

### 2:00 – 2:35 | Live Wallet Portfolio & Two-Category Discovery
- **Visual:** Open **Discover** (showing **Verified direct BTC hedges** vs. **Research only: not a verified hedge**), then show **Portfolio** with a connected wallet displaying verified SPL/Token-2022 holdings, total priced USD value, separate Phoenix perpetuals state, and Jupiter prediction positions.
- **Narration:** "When you connect Phantom or Solflare, EventShield reads your wallet's SOL, SPL, and Token-2022 holdings separately from Phoenix collateral and Jupiter positions, never double-counting and never fabricating prices for unpriced tokens."

### 2:35 – 3:00 | Non-Custodial Safety & Close
- **Visual:** Briefly show **Activity** / unsigned Phoenix registration inspection and the disabled execution badge.
- **Narration:** "Under the hood, EventShield is 100% non-custodial with full unsigned mainnet transaction simulation, Ed25519 pre-signature verification, and live execution safely gated off in this preview. Stay in your trade. Hedge against the event, not your conviction."

---

## Part 2: Five-Minute Technical Walkthrough Outline (5:00)

1. **0:00 – 0:45 | System Architecture (Read-Only vs. Simulation vs. Unsigned Inspection)**
   - Next.js + TypeScript + `@solana/web3.js` 1.x + `@ellipsis-labs/rise` + Jupiter Prediction API.
   - Strict separation between server-side RPC/venue routes (`/api/workspace`, `/api/prepare`, `/api/phoenix-inspection`, `/api/execution`) and non-custodial browser wallet signing.
   - Helius primary + OrbitFlare automatic fallback (`src/rpc/read.ts`), mainnet genesis-hash verified on every RPC call.
2. **0:45 – 1:45 | Deterministic Fixed-Point Risk & Historical Eligibility Engine**
   - `src/risk/engine.ts`, `src/risk/resolution.ts`, `src/risk/protection.ts`: all exposure, orderbook walking, fee, and payout math in `BigInt` micro-USD (zero floating-point rounding drift).
   - `src/product/history.ts`: verifies contiguous Binance `BTCUSDT` daily + 1-minute candles over each touch contract's exact Eastern Time observation window, rejecting already-triggered markets fail-closed.
3. **1:45 – 2:45 | Complete Read-Only Wallet Portfolio & Multi-Asset Boundaries**
   - `src/product/wallet-portfolio.ts`: queries native SOL + SPL Token + Token-2022 via `getParsedTokenAccountsByOwner`, aggregates multi-account mints in `BigInt`, exposes authentic expandable mint addresses, prices verified known mints via Helius `getAssetBatch` (never hardcoding stablecoin prices), and marks tokens without verified market quotes as `unpriced`.
   - Safe multi-asset design: live Phoenix pricing for BTC/ETH/SOL, with BTC-only historical verification strictly isolated so ETH/SOL never reuse BTC rules.
4. **2:45 – 3:55 | Non-Custodial Transaction Inspection & Security Invariants**
   - `src/transactions/routed-buy.ts` & `src/transactions/market-key.ts`: same-slot simulation, Manifest swap vault verification, canonical order ATA custody verification, independent finalized on-chain witness verification of Jupiter `marketIdHash`, and Ed25519 verification of pre-existing Jupiter managed signatures (`src/transactions/signatures.ts`).
   - `src/product/signing.ts` & `src/product/receipts.ts`: verifies unchanged serialized v0 message bytes, preserves pre-existing signatures, persists `'signed'` receipt before transport, and preserves `'unknown'` outcomes for reconciliation.
5. **3:55 – 5:00 | Wallet State Machine, Mobile Handoff & Verification Discipline**
   - `src/wallet/machine.ts`, `src/app/wallet-provider.tsx`, `src/wallet/relay-store.ts`: single reducer state machine, native `<a href="https://.../ul/v1/connect">` iOS Universal Link handoff, and optional 120-second Upstash Redis encrypted callback relay (decryption keys never leave the initiating browser; atomic `GETDEL` single-use consumption).
   - Honest disclosure of automated Vitest + Chromium Playwright E2E coverage vs. physical device testing, and why live execution remains disabled (`EVENTSHIELD_LIVE_EXECUTION_ENABLED=false`) on the public preview.
