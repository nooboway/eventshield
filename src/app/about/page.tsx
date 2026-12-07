import Link from 'next/link'
import {ThemeToggle} from '../theme-toggle'
import {HeroPixelClouds,PixelArrow} from '../slopscan-chrome'

export const metadata={
  title:'About EventShield & the Build | EventShield',
  description:'The story, technical foundations, honest boundaries, and lessons behind building EventShield for the Solana Perps & Prediction Markets Hackathon.',
}

export default function AboutPage(){
  return (
    <>
      <div className="utility-strip">
        <div className="utility-strip-inner">
          <span className="utility-badge">SOLANA</span>
          <span className="utility-copy">
            Perpetual Futures &amp; Prediction Markets Hackathon
            <span className="utility-copy-muted">: read-only demonstration</span>
          </span>
          <Link href="/" className="utility-link">
            <span>Launch workspace</span>
            <PixelArrow color="#36C798" size={10} />
          </Link>
        </div>
      </div>

      <header className="topbar topbar-entry">
        <div className="topbar-inner">
          <Link className="brand" href="/">
            <img src="/brand-mark.svg" alt=""/>
            <span>EventShield</span>
          </Link>
          <span className="headerline">About EventShield &amp; the Build</span>
          <div className="header-actions">
            <ThemeToggle/>
            <Link href="/" className="header-link">
              ← Open EventShield
            </Link>
          </div>
        </div>
      </header>

      <section className="ss-hero-stage ss-hero-compact">
        <HeroPixelClouds />
        <div className="ss-hero-inner">
          <h1 className="ss-hero-title">
            <span>Stay in your trade.</span>
            <br />
            <span>Hedge against the event, not your conviction.</span>
          </h1>
          <p className="ss-hero-sub">
            EventShield is a non-custodial Solana risk workspace that connects perpetual positions with prediction markets so traders can model downside scenarios, check contract eligibility, and understand exact hedge costs and limits before risking funds.
          </p>
          <div className="ss-hero-actions">
            <Link href="/" className="ss-hero-cta">
              <span className="ss-cta-tile" aria-hidden="true">
                <PixelArrow color="#FFFFFF" size={14} />
              </span>
              <span className="ss-cta-label">Try EventShield</span>
            </Link>
            <a
              href="https://github.com/nooboway/eventshield/tree/feat/journey-simplification"
              target="_blank"
              rel="noreferrer"
              className="ss-hero-cta-secondary"
            >
              View GitHub repository
            </a>
          </div>
        </div>
      </section>

      <main className="workspace about-page">

        <div className="about-grid">
          <section className="card">
            <small className="eyebrow">WHY IT EXISTS</small>
            <h2>The problem for perpetual traders</h2>
            <p className="subtle">
              Perpetual futures express directional conviction, yet traders are constantly exposed to specific shocks: sharp price drops, central bank announcements, geopolitical escalations, and regulatory headlines.
            </p>
            <p className="subtle">
              Usually the only choices are closing the trade, giving up conviction and paying spread, or absorbing the drawdown unprotected. Prediction markets price event outcomes directly, but connecting them to a real perpetual position means untangling contract rules, historical touch status, order-book depth, and net payout math by hand.
            </p>
          </section>

          <section className="card">
            <small className="eyebrow">HOW IT WORKS</small>
            <h2>One three-stage protection journey</h2>
            <ol className="about-steps">
              <li>
                <strong>1. Your position</strong>
                <span>Choose a sample BTC, ETH, or SOL trade, or connect Phantom or Solflare to inspect real Phoenix positions and wallet tokens, and model an adverse move.</span>
              </li>
              <li>
                <strong>2. Protection options</strong>
                <span>Review rule-matched live BTC prediction markets alongside clearly separated simulated examples and research-only catalyst markets.</span>
              </li>
              <li>
                <strong>3. Your protection plan &amp; summary</strong>
                <span>Size by budget or desired loss offset, compare requested vs. attainable protection, and review a complete simulation summary before any real funds are ever involved.</span>
              </li>
            </ol>
          </section>
        </div>

        <section className="card">
          <small className="eyebrow">TECHNICAL FOUNDATIONS</small>
          <h2>What is verified today</h2>
          <div className="about-pillars">
            <div>
              <h3>Deterministic risk engine</h3>
              <p className="subtle">
                Fixed-point <code>BigInt</code> micro-USD arithmetic models notional exposure, adverse loss, indicative order-book walking, venue <code>$5</code> minimums, fees, and requested vs. attainable protection without floating-point drift.
              </p>
            </div>
            <div>
              <h3>Fail-closed suitability checks</h3>
              <p className="subtle">
                Live BTC Jupiter contracts are parsed against exact Binance <code>BTCUSDT</code> resolution rules and contiguous historical candles so already-triggered touch markets or stale books are flagged as unsuitable rather than overstated.
              </p>
            </div>
            <div>
              <h3>Authentic read-only portfolio</h3>
              <p className="subtle">
                Reads native SOL, SPL, and Token-2022 balances across accounts with expandable mint addresses and mint-verified valuation, honestly marking tokens without reliable quotes as unpriced and keeping wallet balances separate from Phoenix collateral.
              </p>
            </div>
            <div>
              <h3>Mobile-ready non-custodial wallet flow</h3>
              <p className="subtle">
                Unified Phantom and Solflare connectivity using Wallet Standard on desktop, native iOS Universal Links on mobile, and a short-lived Upstash Redis encrypted callback relay where decryption keys stay strictly in the initiating browser.
              </p>
            </div>
          </div>
        </section>

        <section className="card">
          <small className="eyebrow">VISION &amp; HONEST BOUNDARIES</small>
          <h2>Where EventShield is headed, and what remains planned</h2>
          <p className="subtle">
            The long-term vision is broader event-driven risk management: helping perpetual traders evaluate protection not only against direct price thresholds, but also against geopolitical, macroeconomic, and regulatory catalysts backed by transparent evidence rather than hand-wavy correlations.
          </p>
          <div className="limits-box">
            <strong>What remains experimental or intentionally disabled today</strong>
            <ul>
              <li><strong>Live financial execution is disabled</strong> in this public demonstration. Unsigned transaction preparation and mainnet simulations have been built, but a complete live cross-venue hedge has not yet been executed.</li>
              <li><strong>Verified direct hedges are currently BTC-only.</strong> ETH and SOL run in live-priced Phoenix risk simulation mode with clearly labeled simulated practice contracts, and broader macro/geopolitical markets remain research-only.</li>
              <li><strong>Prediction contracts are not insurance.</strong> Payouts depend on contract settlement timing and cannot prevent an immediate perpetual margin call or liquidation.</li>
            </ul>
          </div>
        </section>

        <section className="card story-card">
          <small className="eyebrow">BUILDER NOTES</small>
          <h2>What building EventShield taught me</h2>
          <p>
            Building EventShield pushed me to treat financial honesty and usability as the same problem. Early on, it was tempting to treat a prediction market like simple downside insurance: multiply contracts by a dollar and move on. Actually modeling the risk forced me to confront every detail that matters in real markets: fixed-point math so fees and venue minimums don&apos;t silently distort small trades, historical candle checks because a touch market that already triggered yesterday cannot protect you tomorrow, and order-book depth ceilings where a user&apos;s budget simply cannot buy more liquidity.
          </p>
          <p>
            The same discipline showed up in wallet engineering. On desktop, connecting a wallet feels effortless, but testing on a real iPhone exposed how easily async calls break iOS Universal Links and how messy cross-browser callbacks get when an app opens outside the default browser. Building an encrypted initiating-browser relay, and aggregating real SPL and Token-2022 balances without fabricating prices for unverified mints, taught me how much invisible plumbing sits behind a trustworthy read-only screen.
          </p>
          <p>
            Perhaps the biggest lesson came at the very end: shipping technically sound pieces is not the same as shipping a coherent product. Our earlier six-tab layout made sense from an engineering perspective, yet it made a trader hunt across separate pages to answer three basic questions. Stepping back to collapse that complexity into one calm three-stage flow, while still showing real limitations like settlement timing versus liquidation, made EventShield feel like something a person could genuinely use.
          </p>
        </section>

        <section className="card thanks-card">
          <h2>Thank you</h2>
          <p className="subtle">
            A sincere thank-you to the Solana Perps &amp; Prediction Markets Hackathon organizers, reviewers, and the broader Solana developer community, especially the teams building Phoenix, Jupiter, Helius, and Solana Wallet Standard, for creating open primitives that make cross-venue tools like EventShield possible to explore.
          </p>
          <div className="btn-row">
            <Link href="/" className="primary about-btn">Launch EventShield →</Link>
            <a
              href="https://eventshield-eta.vercel.app"
              target="_blank"
              rel="noreferrer"
              className="secondary about-btn"
            >
              Public demo
            </a>
            <a
              href="https://github.com/nooboway/eventshield/tree/feat/journey-simplification"
              target="_blank"
              rel="noreferrer"
              className="secondary about-btn"
            >
              GitHub repository
            </a>
          </div>
        </section>

        <footer className="site-footer">
          <div className="footer-left">
            <span>EventShield</span>
            <span className="footer-sep" aria-hidden="true">·</span>
            <Link href="/" className="footer-link">Back to protection journey</Link>
          </div>
          <span>Non-custodial Solana risk workspace · Read-only · Live execution disabled</span>
        </footer>
      </main>
    </>
  )
}
