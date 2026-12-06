# EventShield

**Stay in your trade. Hedge against the event, not your conviction.**

Public demo (read-only / live execution disabled): **https://eventshield-eta.vercel.app**

---

## What EventShield Is & The Problem It Solves

Perpetuals traders on Solana often hold high-conviction directional positions (for example, a BTC long on Phoenix) while facing specific macro or price-threshold risks. Closing the perpetual position sacrifices conviction and pays spread/fees, while leaving it unhedged exposes the trader to sharp drawdowns.

**EventShield** is a non-custodial Solana risk workspace that connects **Phoenix perpetuals** with **Jupiter Prediction Markets**. It lets traders:

1. **Choose their trade** — connect a Solana wallet to inspect existing Phoenix perpetuals positions, inspect any public trader authority, or try a guided sample trade without a wallet.
2. **Understand their risk** — calculate exact fixed-point notional exposure and modeled adverse-scenario losses.
3. **Explore protection** — discover live Jupiter Prediction Markets, clearly separated into **Verified direct BTC hedges** and **Research only — not a verified hedge** catalyst markets.
4. **Customize protection** — size the exact same candidate hedge either by **"I have a protection budget"** or **"I want to cover part of my potential loss"**, visibly contrasting requested vs. actually attainable protection against real order-book depth and venue minimum orders (`$5`).
5. **Compare outcomes** — review conditional payouts, net offset after fees, remaining scenario loss, no-payout stress tests, and explicit settlement/liquidation timing limits.

## Supported Assets & Capabilities

| Asset | Live Phoenix Pricing | Hypothetical Risk Simulation | Verified Direct Jupiter Hedges |
|---|---|---|---|
| **BTC** | Yes (live Phoenix book/mid) | Yes | **Yes** (deterministic rule parsing, Binance historical touch verification, orderbook depth & suitability checks) |
| **ETH** | Yes (live Phoenix book/mid) | Yes | Deferred — clearly labeled simulation only |
| **SOL** | Yes (live Phoenix book/mid) | Yes | Deferred — clearly labeled simulation only |

## How Suitability Decisions Work

EventShield uses a deterministic fixed-point (`BigInt`, micro-USD) financial engine (`src/risk/engine.ts`, `src/risk/resolution.ts`, `src/risk/protection.ts`) with fail-closed suitability gates:
- **Resolution grammar verification:** Parses exact threshold, direction, and touch vs. terminal settlement rules before matching a protective side (`YES`/`NO`).
- **Historical touch verification (`src/product/history.ts`):** Verifies contiguous Binance `BTCUSDT` daily and 1-minute candles over the contract's observation window so already-triggered touch markets are rejected.
- **Liquidity & venue minimum constraints:** Walks indicative order-book depth, enforces Jupiter's `$5` minimum order, and flags overhedging (`excessive`) when the minimum order exceeds the modeled loss.
- **No fabricated correlations:** Indirect crypto/macro markets are surfaced exclusively under **Research only — not a verified hedge**.

## Solana Ecosystem & Infrastructure Integration

- **Phoenix Perpetuals (`@ellipsis-labs/rise`):** Live market metadata, orderbooks, trader subaccount snapshots, and unsigned delegated onboarding / collateral / order preparation.
- **Jupiter Prediction Markets:** Live event discovery, orderbooks, position reads, unsigned routed order builds, independent on-chain market-key witness verification (`src/transactions/market-key.ts`), custody inspection (`src/transactions/routed-buy.ts`), and pre-signature cryptographic verification (`src/transactions/signatures.ts`).
- **Helius & OrbitFlare RPC (`src/rpc/read.ts`):** Mainnet genesis-hash verified reads with Helius primary and OrbitFlare automatic fallback, powering read-only SPL + Token-2022 wallet portfolios (`src/product/wallet-portfolio.ts`) and same-slot unsigned transaction simulations.
- **Wallet Connectivity (`@solana/wallet-adapter-react`, Phantom & Solflare):** Single wallet state machine (`src/wallet/machine.ts`), native iOS Universal Link handoff (`<a href="https://.../ul/v1/connect">`), and an optional short-lived Upstash Redis encrypted callback relay (`/api/wallet-relay`, `/wallet-callback`) where decryption keys remain exclusively in the initiating browser.

## Local Development

```bash
npm install
cp .env.example .env.local   # Configure HELIUS_RPC_URL, ORBITFLARE_RPC_URL, JUPITER_API_KEY
npm run typecheck
npm test
npm run build
npm run dev
```

Keep `EVENTSHIELD_LIVE_EXECUTION_ENABLED=false` and `NEXT_PUBLIC_LIVE_EXECUTION_ENABLED=false` for read-only and unsigned inspection mode.

## Evidence of Hackathon Development

All development history is preserved across commits on GitHub (`https://github.com/nooboway/eventshield`), progressing from Day 1 venue probes (`feat/day1-integration`), Day 2 fixed-point risk engine (`feat/day2-risk-engine`), Day 3 guided product experience (`feat/day3-product-experience`), Day 4 mainnet unsigned inspection and mobile wallet hardening (`feat/day4-mainnet-validation`), and final UX refinements (`feat/final-hackathon-release`), consolidated on the final submission branch (`integration/final-submission`).

## Current Limitations (Honest Disclosure)

- **Live execution is intentionally disabled** on the public deployment (`EVENTSHIELD_LIVE_EXECUTION_ENABLED=false`, `NEXT_PUBLIC_LIVE_EXECUTION_ENABLED=false`). EventShield has **not** executed live mainnet trades; all venue transaction checks in this release are unsigned mainnet simulations and controlled synthetic-key tests.
- **Verified direct hedges are BTC-only:** ETH and SOL are supported for live-priced risk simulation with clearly labeled simulated hedge examples.
- **Settlement timing vs. liquidation:** Prediction market payouts arrive only after event settlement and cannot prevent immediate Phoenix perpetual liquidation.
- **Unpriced wallet tokens:** SPL / Token-2022 holdings outside verified price feeds are displayed transparently as `"Price unavailable"` rather than fabricating USD valuations.
