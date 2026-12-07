# EventShield — Independent Beginner Manual Review Procedure

## Purpose & Honesty Boundary

This document defines a step-by-step manual acceptance protocol for a **first-time human reviewer unfamiliar with EventShield's implementation, perpetual futures, or prediction markets**.

> **Status Disclosure (as of December 7, 2026):**
> - **Automated verification (completed):** TypeScript (`tsc --noEmit`), 94 Vitest unit/integration tests, Next.js production build, 6 Playwright E2E regression tests (desktop `1280px` & mobile `390px`), and an unmocked live-mainnet Playwright walkthrough against `https://eventshield-step1.vercel.app` (`cf3735f37f038d272172bfe4ad3612d796a7a761`) all passed.
> - **Owner physical review (partial):** The project author physically tested wallet connectivity and the 3-stage journey on an iPhone and requested the Stage 3 summary and `/about` refinements.
> - **Independent third-party human validation (NOT YET PERFORMED):** No external person unfamiliar with the codebase has executed this checklist yet. Do **not** cite this checklist as completed independent human validation until the sign-off table below is filled in by an independent tester.

---

## Manual Review Protocol (No Guidance, ~5–8 Minutes)

**Target URL:** https://eventshield-step1.vercel.app  
**Recommended devices:** One desktop browser and one smartphone (e.g., iPhone Safari/Chrome).  
**Prerequisite:** No Solana wallet or funds required for Tasks 1–6.

### Task 1 — First Impression & Purpose (Entry Screen)
1. Open the URL without reading any documentation.
2. In your own words, state what EventShield does and whether connecting a wallet is required.
3. Confirm whether real-money trading appears enabled or disabled.
- **Pass condition:** Tester immediately understands the purpose without jargon confusion, sees two clear starting choices, and knows live execution is disabled.

### Task 2 — Position & Loss Modeling (Stage 1)
1. Click **Start with a sample position →**.
2. Change the position size (e.g., to `0.2` BTC) and select a downside move (e.g., `−10%`).
3. Read the displayed exposure and modeled dollar loss aloud.
- **Pass condition:** Tester understands how much they could lose in the selected scenario and knows the position is simulated (not real money).

### Task 3 — Market Discovery & Separation (Stage 2)
1. Click **Find protection options →**.
2. Identify one live BTC downside contract and state what price event must happen for it to pay.
3. Locate the **Other open Jupiter markets to explore** section and state whether EventShield treats those as verified hedges.
- **Pass condition:** Tester distinguishes rule-matched BTC candidates, simulated practice contracts, and `Research only — not a verified hedge` markets without confusion.

### Task 4 — Protection Sizing & Completion Summary (Stage 3 → Summary)
1. Click **Evaluate this hedge →** on a live BTC contract (e.g., `BTC drops to or below $40,000.00`).
2. If prompted by the scenario note, click **Set scenario to $40,000.00**.
3. Switch between **I have a protection budget** and **I want to cover part of my potential loss**.
4. Explain the difference between:
   - Protection budget
   - Desired loss offset
   - Actual attainable protection
5. Click **Review my protection plan →** and inspect the summary and **What happens when live execution is enabled?**.
- **Pass condition:** Tester finishes cleanly, confirms numbers match Stage 3, understands outcomes both if the prediction pays and if it does not, and is certain no real trade was executed.

### Task 5 — Editing, Back Navigation & Unsuitable Contract Handling
1. Click **← Edit protection plan**, then use browser **Back** and **Forward**.
2. Click **Edit position**, change BTC size to `0.0005`, and return to **Your protection plan**.
- **Pass condition:** Previous inputs are preserved across navigation; tiny position triggers a clear overhedging warning rather than a dead end or misleading recommendation.

### Task 6 — About Page & Mobile Usability
1. Click **About EventShield & the Build** in the footer.
2. Check readability and navigation back to the app on a phone screen.
- **Pass condition:** Zero clipped controls, zero horizontal scrolling, readable text, working link back to `/`.

### Task 7 — Optional Read-Only Wallet Check
1. Connect Phantom or Solflare (read-only).
2. Confirm actual wallet balances display separately from Phoenix positions, unpriced tokens show `Price unavailable`, and an empty Phoenix wallet never presents a hypothetical position as real.

---

## Independent Reviewer Sign-Off (Pending)

| Task | Reviewer Result (`PASS` / `PARTIAL` / `FAIL`) | Confusion Points / Notes |
|---|---|---|
| 1. Entry & purpose | *(Pending independent human test)* | |
| 2. Stage 1 position & loss | *(Pending independent human test)* | |
| 3. Stage 2 options & separation | *(Pending independent human test)* | |
| 4. Stage 3 sizing & summary | *(Pending independent human test)* | |
| 5. Back/edit & unsuitable contract | *(Pending independent human test)* | |
| 6. `/about` & mobile layout | *(Pending independent human test)* | |
| 7. Optional wallet check | *(Pending independent human test)* | |

- **Reviewer Name / Role:** *(Unassigned — independent human review not yet completed)*
- **Date & Device:** *(Pending)*
