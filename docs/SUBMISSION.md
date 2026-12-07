# EventShield: Hackathon Submission Description

## Tagline
**Stay in your trade. Hedge against the event, not your conviction.**

## Elevator Pitch
EventShield is a non-custodial Solana risk workspace that connects **Phoenix perpetuals** with **Jupiter Prediction Markets**. Instead of closing a high-conviction perp trade ahead of a dangerous catalyst or price level, traders can model their adverse-scenario loss, discover verified direct prediction hedges, size protection by budget or target loss offset, and inspect exact costs, conditional payouts, and failure modes, before ever signing a transaction.

## Target Users
- **Active Solana perpetuals traders** on Phoenix who want structured, event-based downside or upside protection without closing their core position.
- **Beginner and intermediate DeFi traders** who want an intuitive, wallet-free guided way to understand perpetual exposure, conditional event hedges, and liquidity/settlement trade-offs.

## Core Innovation
1. **Deterministic Cross-Venue Risk & Suitability Engine:** Uses fixed-point `BigInt` micro-USD arithmetic to align Phoenix perpetual exposures with Jupiter Prediction contract rules, verifying historical Binance `BTCUSDT` candle eligibility, indicative order-book depth, `$5` venue minimums, and overhedging thresholds, failing closed rather than fabricating probabilities or correlations.
2. **Transparent Discovery Without False Precision:** Separates **Verified direct BTC hedges** from **Research only: not a verified hedge** catalyst markets, and clearly separates live-priced **ETH/SOL risk simulation** from BTC-verified hedges.
3. **Non-Custodial Transaction Inspection & Mobile Wallet Architecture:** Includes full unsigned mainnet simulation of Phoenix delegated onboarding and Jupiter routed prediction orders (verifying pre-existing Jupiter Ed25519 signatures, order custody, and independent finalized market-key witnesses), paired with a unified Solana Wallet Adapter state machine and an encrypted initiating-browser callback relay for mobile browsers.

## Actual Working Features
- **5-Step Guided Walkthrough (wallet-free):** Choose BTC, ETH, or SOL trade → model adverse move → explore protection → size by `"I have a protection budget"` or `"I want to cover part of my potential loss"` → compare unprotected, win, and no-payout outcomes with mobile-friendly scenario cards.
- **Complete Read-Only Wallet Portfolio:** Connects Phantom or Solflare (desktop extensions, in-app browsers, and native iOS Universal Links) to display verified SPL & Token-2022 balances, reliable USD valuations (with honest `"Price unavailable"` labels for unpriced tokens), Phoenix perpetual subaccounts, and Jupiter prediction positions, strictly separated to prevent double-counting.
- **Two-Category Live Event Discovery:** Live Jupiter Prediction Market listings split into Verified Direct BTC Hedges and Research-Only Markets.
- **Unsigned Transaction Inspection & Recovery Rehearsal:** Server-verified unsigned transaction inspection for Phoenix registration and Jupiter buys/sales/claims, plus execution receipt persistence and recovery state modeling, with live submission safely disabled (`false`) on the public preview.

## Solana Ecosystem Integration
- **Phoenix Perpetuals (`@ellipsis-labs/rise`)** for live BTC/ETH/SOL prices, trader subaccount reads, and unsigned onboarding/order inspection.
- **Jupiter Prediction Markets** for live event discovery, orderbooks, positions, and unsigned managed order inspection.
- **Helius & OrbitFlare RPC** with mainnet genesis-hash verification and automatic read/simulation failover.
- **Solana Wallet Adapter & Wallet Standard** for non-custodial desktop and mobile connectivity.
