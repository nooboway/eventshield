# EventShield

**EventShield: Perpetual Futures & Prediction Markets Consumer Application and Emerging Trading Infrastructure on Solana**

*Stay in your trade. Hedge against the event, not your conviction.*

EventShield connects perpetual futures exposure with prediction markets to make event-driven risk management more accessible and actionable.

Its consumer application allows traders to inspect supported Phoenix perpetual positions, explore prediction markets through Jupiter, evaluate contract suitability, calculate potential protection, and compare financial outcomes in one unified experience.

Beyond protection planning, EventShield is developing the execution infrastructure for wallet-authorized hedging, verified on-chain fills, and coordinated management of perpetual and prediction-market positions.

Its longer-term vision extends to real-world event intelligence, automated protection strategies, and deeper composability between perpetual futures and prediction markets.

**Today, EventShield provides the risk-analysis and protection-planning foundation. Live cross-venue hedge execution remains under development.**

[Live Application](https://eventshield-eta.vercel.app) · [GitHub](https://github.com/nooboway/eventshield) · [Solana Hackathon](https://hackathons.solana.com/hackathons/perps-and-prediction-markets) · [Product Demo (2:32)](https://youtu.be/3PC3bH6rUp8) · Technical Walkthrough (4:55) *(link coming soon)*

> **Quick Test (no wallet required):** Open the live app → load the Sample BTC Long → inspect the liquidation-vs.-trigger warning → adjust coverage to 75% to compare both conditional outcomes.

---

## The Problem & Solution

Perpetual futures traders face sudden downside or upside shocks from price thresholds, macroeconomic announcements, geopolitical developments, and regulatory catalysts. Closing a perpetual trade sacrifices conviction and incurs spread, while leaving it unprotected exposes the position to sharp drawdowns.

EventShield connects perpetual exposure with prediction markets that pay `$1` per contract if a specific event occurs. Rather than showing isolated odds, EventShield analyzes candidate contracts directly in the context of a trader's actual or simulated position, answering three questions in one connected workflow:

1. **What am I holding, and what could I lose?**
2. **Which prediction markets pass suitability checks and could offset that loss?**
3. **What would protection cost, what coverage is actually attainable, and what happens if the event pays or does not pay?**

## The Three-Stage Journey

1. **Your Position:** Start without a wallet using a BTC, ETH, or SOL sample trade, inspect a public Phoenix trader address, or connect Phantom or Solflare to load real on-chain token balances and Phoenix perpetual positions.
2. **Protection Options:** Discover live open Jupiter prediction markets aligned with your position, clearly separated into rule-matched direct BTC candidates, simulated practice contracts, and `Research only: not a verified hedge` markets.
3. **Your Protection Plan & Summary:** Validate live Binance historical candle eligibility and indicative order-book depth, size protection smoothly by spending budget or desired loss offset, compare unprotected vs. protected outcomes, and review a complete simulation summary with a clearly labelled preview of future live execution.

## Implemented Capabilities

- **Wallet-optional simulation:** Complete the entire three-stage journey without connecting a wallet or risking funds.
- **Authentic read-only wallet portfolio:** Reads native SOL, SPL, and Token-2022 balances directly from Solana mainnet RPC with expandable mint addresses, mint-verified USD valuation via **Helius DAS `getAssetBatch`** with **Jupiter Price API V3** fallback (never hardcoding stablecoins to `$1`), and honest `Price unavailable` labelling for unpriced tokens.
- **Deterministic fixed-point risk engine:** `BigInt` micro-USD calculations for notional exposure, adverse loss, order-book depth walking, `$5` venue minimums, fees, and requested vs. attainable protection.
- **Fail-closed suitability checks:** Verifies exact BTC/USDT resolution rules, contiguous Binance `BTCUSDT` candle history (`no_prior_touch_verified`), quote freshness, liquidity depth, and overhedging guards.
- **Responsive Light & Dark themes:** Full Light, Dark (Solana-inspired), and System theme support across desktop and iPhone viewports.
- **Non-custodial mobile wallet architecture:** Phantom and Solflare via Wallet Standard, native iOS Universal Links, and an encrypted initiating-browser Upstash Redis callback relay.

## Core Integrations & Technology Stack

| Layer | Technology |
|---|---|
| Application | Next.js 16, React, TypeScript |
| Blockchain | Solana Mainnet |
| Perpetuals | Phoenix Perpetuals (`@ellipsis-labs/rise`) |
| Prediction Markets & Fallback Pricing | Jupiter Prediction Markets & Jupiter Price API V3 |
| RPC & Primary Token Valuation | Helius Developer RPC / DAS (`getAssetBatch`), OrbitFlare fallback |
| Wallets & Mobile Relay | Phantom, Solflare, Wallet Standard, Upstash Redis |
| Hosting & Testing | Vercel, Vitest (113 unit & adversarial tests), Playwright E2E |

## Local Setup & Verification

```bash
git clone https://github.com/nooboway/eventshield.git
cd eventshield
npm install
cp .env.example .env.local   # Configure HELIUS_RPC_URL, JUPITER_API_KEY, and optional Upstash KV vars
npm run dev
```

Run verification:

```bash
npm run typecheck
npm test
npm run build
```

Keep `EVENTSHIELD_LIVE_EXECUTION_ENABLED=false`, `NEXT_PUBLIC_LIVE_EXECUTION_ENABLED=false`, and `EVENTSHIELD_EXECUTION_SCOPE=disabled` for read-only and simulation mode.

## Current Limitations & Roadmap

- **Live execution is intentionally disabled** on the public deployment (`EVENTSHIELD_LIVE_EXECUTION_ENABLED=false`). Unsigned transaction preparation has been built and simulated, but a live real-money cross-venue hedge has not yet been executed.
- **Verified direct hedges are currently BTC-only.** ETH and SOL run in live-priced Phoenix risk simulation mode with clearly labelled simulated practice contracts; broader catalyst markets remain research-only.
- **Prediction contracts are not insurance.** Payouts arrive only after market settlement and cannot prevent immediate Phoenix perpetual liquidation.

**Upcoming roadmap:**
- Wallet-authorized live cross-venue hedge execution with on-chain fill reconciliation.
- Evidence-based geopolitical, macroeconomic, and regulatory event risk matching.
- Ongoing position monitoring, exit workflows, and portfolio-level event protection.

---

[Try EventShield](https://eventshield-eta.vercel.app) · [Explore the Code](https://github.com/nooboway/eventshield) · [Solana Hackathon](https://hackathons.solana.com/hackathons/perps-and-prediction-markets)
