# EventShield

**Stay in your trade. Hedge against the event, not your conviction.**

Event-driven protection for perpetual futures traders, powered by prediction markets on Solana.

[Live Demo](https://eventshield-eta.vercel.app) · [GitHub](https://github.com/nooboway/eventshield) · [Solana Hackathon](https://hackathons.solana.com/hackathons/perps-and-prediction-markets)

---

## The Problem

Perpetual futures traders are exposed to more than price movements. Geopolitical developments, economic announcements, monetary policy decisions, and unexpected market events can significantly affect their positions.

Their usual response is to close, reduce, or directly hedge those positions.

But what if traders could stay in their trades while exploring prediction-market contracts that pay when specific adverse events occur?

Finding those contracts, assessing their suitability, and understanding their financial implications is difficult.

## The Solution

EventShield connects perpetual positions with prediction markets to help traders discover, evaluate, and plan event-driven protection strategies.

Instead of simply showing prediction-market odds, EventShield analyzes potential protection in the context of a trader's actual or simulated exposure.

It answers three questions:

1. **What am I holding, and what could I lose?**
2. **Which prediction markets might help protect me?**
3. **What would protection cost, and how would it change my outcomes?**

## How It Works

### 1. Your Position

Connect Phantom or Solflare to inspect supported positions, or try a sample trade without connecting a wallet.

Choose BTC, ETH, or SOL, configure your exposure, and explore potential downside scenarios.

### 2. Protection Options

Explore relevant prediction-market contracts, including:

- **Direct price events:** Will BTC fall below a specified price?
- **Geopolitical events:** Will a military conflict escalate?
- **Macroeconomic events:** Will the Federal Reserve change interest rates?
- **Regulatory events:** Will a major cryptocurrency regulation pass?

> Broader geopolitical and macroeconomic event matching is part of EventShield's roadmap. The current implementation focuses on BTC direct-hedge analysis and clearly labelled exploratory markets.

EventShield distinguishes suitability-checked opportunities from speculative, simulated, or unsuitable contracts.

### 3. Your Protection Plan

Choose a protection budget or desired loss offset.

EventShield calculates and compares:

- Estimated protection cost and attainable coverage.
- Potential loss without protection.
- Potential outcome if the prediction pays.
- Potential outcome if it does not.
- Liquidity, timing, and settlement limitations.

*All results are scenario estimates, not guaranteed outcomes.*

## Key Features

- **Wallet-optional simulation:** Explore protection without risking funds.
- **Live portfolio inspection:** Read-only SOL, SPL, Token-2022, and supported Phoenix position data.
- **Portfolio valuation:** Mint-verified USD estimates where reliable pricing is available.
- **Prediction-market discovery:** Supported Jupiter integrations.
- **Deterministic risk engine:** Exposure modeling, suitability checks, and hedge sizing.
- **Transparent comparisons:** Requested versus attainable protection and conditional financial outcomes.
- **Mobile wallet support:** Phantom and Solflare connectivity with encrypted callback recovery.
- **Non-custodial design:** Users retain control of their wallets.

## Technology

| Component | Technology |
|---|---|
| Application | Next.js, TypeScript |
| Blockchain | Solana |
| Perpetuals | Phoenix / Rise SDK |
| Prediction markets | Jupiter |
| Wallets | Phantom, Solflare, Wallet Standard |
| Infrastructure | Helius, Upstash Redis, Vercel |
| Testing | Unit tests, Playwright |

## Getting Started

```bash
git clone https://github.com/nooboway/eventshield.git
cd eventshield
npm install
npm run dev
```

Configure the required server-side RPC and integration credentials for live data access.

Run verification:

```bash
npm run typecheck
npm test
npm run build
```

## Current Status & Roadmap

EventShield currently supports read-only wallet integration, position simulation, prediction-market discovery, suitability analysis, and protection planning.

Real-money trading is intentionally disabled in the public application. Unsigned transaction preparation has been developed, but a complete live cross-venue hedge has not yet been demonstrated.

Upcoming priorities:

- Broader geopolitical, macroeconomic, and regulatory event discovery with evidence-based risk matching.
- Verified wallet-authorized prediction-market and perpetual execution.
- Position monitoring, hedge management, and portfolio-level event-risk analysis.

> Prediction-market contracts are not insurance. Event occurrence does not guarantee an adverse price movement or successful protection.

## Built for the Solana Perps & Prediction Markets Hackathon

EventShield bridges two powerful financial primitives: perpetual futures express market exposure; prediction markets price event outcomes.

We're bringing them together to make event-driven risk management more accessible, transparent, and actionable.

[Try EventShield](https://eventshield-eta.vercel.app) · [Explore the Code](https://github.com/nooboway/eventshield)

*Stay in your trade. Hedge against the event, not your conviction.*
