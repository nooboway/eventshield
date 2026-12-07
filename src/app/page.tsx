'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
const Wallet = dynamic(() => import('./wallet'), { ssr: false })
import { useEventShieldWallet } from './wallet-provider'
import { WalletHoldings } from './wallet-holdings'
import { ThemeToggle } from './theme-toggle'
import { FolderTabBg, HeroPixelClouds, PixelArrow, PixelKickerIcon } from './slopscan-chrome'
import { Prepare } from './prepare'
import { CollateralReview } from './collateral'
import { WalletReceipts } from './receipts'
import { Recovery } from './recovery'
import { Chart, usd } from './chart'
import { decimal, exposure, value, size, scenario, type Exposure, type Market } from '../risk/engine'
import { parseRule, protectiveSide, outcome, type Horizon, type Rule } from '../risk/resolution'
import { protectionEstimate } from '../risk/protection'
import { evaluateHedgeEffectiveness, type LiquidationContext } from '../risk/effectiveness'
import { budgetSliderRange, describeProtectionConstraint, formatContracts, formatUsdMicro, type LossBasis } from '../product/protection-calculator'
import type { analysis, SupportedAsset } from '../product/analysis'
import type { portfolio } from '../risk/portfolio'
import type { WalletPortfolioSnapshot } from '../product/wallet-portfolio'
import type { EventMarket } from '../domain/types'
import { useRead } from './read'

type Wire<T> = T extends bigint ? string : T extends object ? { [K in keyof T]: Wire<T[K]> } : T
type Analysis = Wire<Awaited<ReturnType<typeof analysis>>>
type LiveMarket = EventMarket & { openTime?: string | number; result?: string | null; pricing?: { buyYesPriceUsd?: string; buyNoPriceUsd?: string } }
type View = 'entry' | 'position' | 'options' | 'plan' | 'summary' | 'wallet'
type SourceMode = 'sample' | 'wallet' | 'inspect'

const ASSET_CONFIG: Record<SupportedAsset, {
  exponent: number
  defaultQty: string
  presets: string[]
  fallbackPrice: number
  verifiedHedges: boolean
}> = {
  BTC: { exponent: 4, defaultQty: '0.1', presets: ['0.1', '0.01', '0.001'], fallbackPrice: 60000, verifiedHedges: true },
  ETH: { exponent: 3, defaultQty: '1', presets: ['1', '0.5', '0.1'], fallbackPrice: 2500, verifiedHedges: false },
  SOL: { exponent: 2, defaultQty: '10', presets: ['10', '5', '1'], fallbackPrice: 120, verifiedHedges: false },
}

const HASH_TO_VIEW: Record<string, View> = {
  entry: 'entry',
  start: 'entry',
  position: 'position',
  sample: 'position',
  options: 'options',
  discover: 'options',
  plan: 'plan',
  protection: 'plan',
  summary: 'summary',
  wallet: 'wallet',
  portfolio: 'wallet',
  activity: 'wallet',
}

const money = (n: bigint | null | undefined) => usd(n == null ? null : String(n))
const formatDate = (unixSec: number) => new Date(unixSec * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) + ' UTC'

function positive(input: string, places = 6): bigint | null {
  if (!input || input.length > 20) return null
  try { const v = decimal(input, places); return v > 0n ? v : null } catch { return null }
}

function formatMarketHeadline(title: string, rule: Rule | null, asset: SupportedAsset): string {
  const clean = title.trim()
  if (rule) {
    const dirText = rule.down ? 'drops to or below ' : 'rises to or above '
    const closeText = rule.down ? 'closes at or below ' : 'closes at or above '
    // Replace terse venue titles (e.g. "↓ 40,000" or date-only strings) with plain English
    if (!clean || clean.length < 14 || /^[↓↑$0-9,.\s]+$/.test(clean)) {
      return asset + ' ' + (rule.kind === 'touch' ? dirText : closeText) + money(rule.threshold)
    }
  }
  return clean || 'Prediction market'
}

function explainTrigger(rule: Rule, side: 'YES' | 'NO', closeSec: number, asset = 'BTC'): string {
  const date = formatDate(closeSec)
  const dir = rule.down ? 'at or below ' : 'at or above '
  if (rule.kind === 'touch') {
    return side === 'YES'
      ? 'Pays $1 per YES contract if Binance ' + asset + '/USDT touches ' + dir + money(rule.threshold) + ' before ' + date + '.'
      : 'Pays $1 per NO contract if Binance ' + asset + '/USDT stays away from ' + money(rule.threshold) + ' through ' + date + '.'
  }
  return side === 'YES'
    ? 'Pays $1 per YES contract if Binance ' + asset + '/USDT closes ' + dir + money(rule.threshold) + ' on ' + date + '.'
    : 'Pays $1 per NO contract if Binance ' + asset + '/USDT does not close ' + dir + money(rule.threshold) + ' on ' + date + '.'
}

function plainSuitabilityReason(a: Analysis | undefined, fallbackError?: string): string {
  if (!a) return fallbackError || 'Market suitability evidence is currently unavailable.'
  if (a.history?.state === 'prior_touch_verified') {
    return 'A qualifying price touch already occurred during this contract’s observation window, so it can no longer serve as forward protection.'
  }
  if (a.history && String(a.history.state).includes('unknown')) {
    return 'Historical observation candles could not be fully verified for this contract, so EventShield refuses to certify it as a reliable hedge.'
  }
  if (a.result.quality.reasons.length) {
    return a.result.quality.reasons.join(' · ')
  }
  return fallbackError || 'This contract does not meet EventShield’s eligibility checks for your current scenario.'
}

export default function Page() {
  const { openPicker, pendingSignActive, cancelPendingSign } = useEventShieldWallet()

  // Navigation & mode state (persists seamlessly across browser Back/Forward)
  const [view, setView] = useState<View>('entry')
  const [lastJourneyView, setLastJourneyView] = useState<'entry' | 'position' | 'options' | 'plan' | 'summary'>('position')
  const [sourceMode, setSourceMode] = useState<SourceMode>('sample')
  const [owner, setOwner] = useState('')
  const [authority, setAuthority] = useState('')
  const [inspection, setInspection] = useState('')
  const [positionKey, setPositionKey] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [clock, setClock] = useState(0)
  const pendingWalletConnectRef = useRef(false)
  const viewRef = useRef<View>('entry')
  viewRef.current = view

  // Stage 1: Position & adverse scenario state
  const [asset, setAsset] = useState<SupportedAsset>('BTC')
  const [side, setSide] = useState<'long' | 'short'>('long')
  const [qty, setQty] = useState('0.1')
  const [move, setMove] = useState(8)
  const [manualRef, setManualRef] = useState<string | null>(null)
  const [entryInput, setEntryInput] = useState<string | null>(null)
  const [adverseInput, setAdverseInput] = useState('')
  const [leverage, setLeverage] = useState('2')
  const [anchor, setAnchor] = useState(ASSET_CONFIG.BTC.fallbackPrice)

  // Stage 2: Market discovery & selection state
  const [marketId, setMarketId] = useState('')
  const [assessed, setAssessed] = useState<Record<string, { suitable: boolean; summary: string }>>({})
  const [sort, setSort] = useState<'match' | 'expiry'>('match')
  const [filter, setFilter] = useState('')
  const [researchFilter, setResearchFilter] = useState('')

  // Stage 3: Protection sizing & stress-test state
  const [sizingMode, setSizingMode] = useState<'Coverage' | 'Budget'>('Coverage')
  const [lossBasis, setLossBasis] = useState<LossBasis>('scenario')
  const [target, setTarget] = useState('50')
  const [budget, setBudget] = useState('100')
  const [days, setDays] = useState('1')
  const [feePct, setFeePct] = useState('1')
  const [closingInput, setClosingInput] = useState('')
  const [extremeInput, setExtremeInput] = useState('')
  const [workflow, setWorkflow] = useState('Protect Existing Position')
  const [dossierTab, setDossierTab] = useState<'position' | 'options' | 'sizing' | 'summary'>('position')

  const [now] = useState(() => Math.floor(Date.now() / 1000))
  const sampleEnd = now + 7 * 86400

  const go = useCallback((next: View) => {
    setView(next)
    if (next !== 'wallet') setLastJourneyView(next)
    if (typeof window !== 'undefined') {
      if (window.location.hash.slice(1) !== next) window.location.hash = next
      window.scrollTo({ top: 0 })
    }
  }, [])

  const marketIdRef = useRef('')
  marketIdRef.current = marketId

  // Sync browser Back/Forward & gracefully redirect legacy hashes (#sample, #discover, #protection, #portfolio, #activity)
  useEffect(() => {
    const sync = () => {
      const raw = window.location.hash.slice(1).toLowerCase()
      let mapped = HASH_TO_VIEW[raw] ?? 'entry'
      if (raw === 'sample') setSourceMode('sample')
      if ((raw === 'protection' || mapped === 'plan' || mapped === 'summary') && !marketIdRef.current) {
        mapped = 'options'
      }
      setView(mapped)
      if (mapped !== 'wallet') setLastJourneyView(mapped)
      if (raw && raw !== mapped) {
        window.history.replaceState(null, '', '#' + mapped)
      }
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  // Periodic price/quote tick (15s for active journey)
  useEffect(() => {
    const timer = setInterval(() => setClock(n => n + 1), 15000)
    return () => clearInterval(timer)
  }, [])

  // Wallet connect/disconnect handler
  const accountChanged = useCallback((address: string) => {
    setOwner(address)
    setPositionKey('')
    if (address) {
      setSourceMode('wallet')
      if (pendingWalletConnectRef.current || viewRef.current === 'entry') {
        pendingWalletConnectRef.current = false
        go('position')
      }
    } else {
      pendingWalletConnectRef.current = false
      setSourceMode(prev => prev === 'wallet' ? 'sample' : prev)
    }
  }, [go])

  // Data fetching (only fetch what is needed for active views)
  const needsMarketData = view !== 'entry'
  const person = sourceMode === 'inspect' ? inspection : sourceMode === 'wallet' ? owner : ''
  const trader = useRead<{ accounts: Wire<ReturnType<typeof portfolio>>; slot: number }>(
    person ? 'view=trader&owner=' + encodeURIComponent(person) + '&r=' + refresh : '',
    { keepPrevious: true }
  )
  const positions = useRead<{ data: Record<string, unknown>[] }>(
    owner ? 'view=positions&owner=' + encodeURIComponent(owner) + '&r=' + refresh : '',
    { keepPrevious: true }
  )
  const balances = useRead<WalletPortfolioSnapshot>(
    owner ? 'view=balances&owner=' + encodeURIComponent(owner) + '&r=' + refresh : '',
    { keepPrevious: true }
  )

  const allPositions = useMemo(
    () => trader.data?.accounts.flatMap(a => a.positions.map(p => ({ key: a.index + '-' + p.source.symbol, subaccount: a.index, p }))) ?? [],
    [trader.data]
  )

  // Auto-select first BTC position (or first position) when wallet/trader loads
  useEffect(() => {
    if (sourceMode !== 'sample' && !positionKey && allPositions.length > 0) {
      const btc = allPositions.find(x => x.p.source.symbol === 'BTC') ?? allPositions[0]
      if (btc) setPositionKey(btc.key)
    }
  }, [sourceMode, positionKey, allPositions])

  const selectedObserved = allPositions.find(x => x.key === positionKey)
  const observedAccount = selectedObserved ? trader.data?.accounts.find(a => a.index === selectedObserved.subaccount) : undefined
  const actual = selectedObserved?.p
  const isObserved = sourceMode !== 'sample' && Boolean(actual)

  const activeAsset: SupportedAsset = isObserved
    ? (actual?.source.symbol === 'ETH' || actual?.source.symbol === 'SOL' ? actual.source.symbol : 'BTC')
    : asset
  const cfg = ASSET_CONFIG[activeAsset]

  const ref = useRead<{ price: string; at: number; asset?: SupportedAsset }>(
    needsMarketData ? 'view=reference&asset=' + activeAsset + '&sample=1&r=' + (refresh + Math.floor(clock / 4)) : ''
  )
  const markets = useRead<LiveMarket[]>(
    (view === 'options' || view === 'plan' || view === 'summary') && cfg.verifiedHedges ? 'view=events&refresh=' + refresh : '',
    { keepPrevious: true }
  )

  // Effective position parameters
  const activeSide: 'long' | 'short' = isObserved
    ? (actual?.normalized?.lots.startsWith('-') ? 'short' : 'long')
    : side
  const activeQty = isObserved
    ? (actual?.normalized?.units.replace('-', '') ?? '')
    : qty
  const down = activeSide === 'long'

  const observedRefPrice = isObserved && actual?.normalized?.reference
    ? String(Number(actual.normalized.reference) / 1e6)
    : ''
  const observedEntryPrice = isObserved && actual?.source.entryPriceUsd
    ? String(actual.source.entryPriceUsd)
    : ''
  const liveRefDefault = observedRefPrice || ref.data?.price || String(cfg.fallbackPrice)
  const reference = manualRef !== null ? manualRef : liveRefDefault
  const entry = entryInput !== null ? entryInput : (observedEntryPrice || liveRefDefault)
  const suggestedAdverse = String(Number((Number(reference) * (1 + (down ? -move : move) / 100)).toFixed(6)))
  const adversePrice = adverseInput || suggestedAdverse
  const exitPrice = closingInput || adversePrice

  const r = positive(reference)
  const e = positive(entry)
  const q = positive(activeQty, cfg.exponent)
  const ap = positive(adversePrice)
  const exit = positive(exitPrice)
  const bank = positive(leverage)

  const exposureInput: Exposure | null = r && q
    ? { asset: activeAsset, reference: r, entry: isObserved && !entryInput && !observedEntryPrice ? null : e, lots: q * (down ? 1n : -1n), exponent: cfg.exponent, liquidation: null }
    : null
  const portfolioMetrics = exposureInput ? exposure(exposureInput) : null
  const loss = exposureInput && ap ? -value(exposureInput, ap - exposureInput.reference) : null
  const validPosition = Boolean(exposureInput && loss && loss > 0n && (sourceMode === 'sample' || isObserved))
  const pct = r && ap ? Number((ap - r) * (down ? -10000n : 10000n) / r) / 100 : 0

  function switchAsset(next: SupportedAsset) {
    const nextCfg = ASSET_CONFIG[next]
    setAsset(next)
    setQty(nextCfg.defaultQty)
    setManualRef(null)
    setEntryInput(null)
    setAdverseInput('')
    setClosingInput('')
    setExtremeInput('')
    setMarketId('')
    setAnchor(nextCfg.fallbackPrice)
  }

  function selectMove(n: number) {
    setMove(n)
    setAdverseInput('')
    setClosingInput('')
  }

  function startSampleFlow() {
    setSourceMode('sample')
    setPositionKey('')
    setMarketId('')
    go('position')
  }

  function startWalletFlow() {
    setSourceMode('wallet')
    if (owner) {
      go('position')
    } else {
      pendingWalletConnectRef.current = true
      openPicker()
    }
  }

  function startInspectFlow() {
    setSourceMode('inspect')
    setMarketId('')
    go('position')
  }

  // Stage 2: Build simulated practice contracts (clearly separated from live verified markets)
  const simulatedContracts = useMemo(() => {
    const baseAnchor = Number(reference) > 0 ? Number(reference) : anchor
    return [0.05, 0.1].map((distance, i) => {
      const price = Math.max(1, Math.round(baseAnchor * (1 + (down ? -distance : distance))))
      const askStr = i === 0 ? '0.25' : '0.12'
      const depthStr = i === 0 ? '1200' : '150'
      return {
        marketId: 'sample-' + activeAsset + '-' + i,
        title: activeAsset + (down ? ' closes at or below $' : ' closes at or above $') + price.toLocaleString('en-US'),
        status: 'open',
        result: null,
        tradable: true,
        openTime: String(now),
        closeTime: String(sampleEnd),
        rulesPrimary: 'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or ' + (down ? 'below' : 'above') + ' $' + price + '; otherwise it resolves to NO.',
        displayRules: 'Simulated practice contract: resolves to YES if ' + activeAsset + '/USDT closes at or ' + (down ? 'below' : 'above') + ' $' + price.toLocaleString('en-US') + ' at the hypothetical expiry; otherwise it resolves to NO.',
        askStr,
        depthStr,
      }
    })
  }, [activeAsset, anchor, down, now, reference, sampleEnd])

  // Categorize live Jupiter open markets: Verified direct BTC hedges vs Research-only catalysts
  const { directCandidates, researchMarkets } = useMemo(() => {
    const open = (markets.data ?? []).filter(m => m.status === 'open' && m.tradable !== false)
    if (!cfg.verifiedHedges || !exposureInput) {
      return { directCandidates: [] as { market: LiveMarket; rule: Rule; side: 'YES' | 'NO'; triggersAtScenario: boolean }[], researchMarkets: open }
    }
    const direct: { market: LiveMarket; rule: Rule; side: 'YES' | 'NO'; triggersAtScenario: boolean }[] = []
    const directIds = new Set<string>()
    for (const m of open) {
      if (!m.rulesPrimary) continue
      const parsed = parseRule({
        marketId: m.marketId,
        title: m.title,
        rulesPrimary: m.rulesPrimary,
        rulesSecondary: m.rulesSecondary ?? undefined,
        status: String(m.status),
        openTime: String(m.openTime ?? ''),
        closeTime: String(m.closeTime),
      })
      if (!parsed) continue
      const pSide = protectiveSide(parsed, exposureInput)
      if (!pSide) continue
      const triggersAtScenario = Boolean(ap && outcome(parsed, pSide, { price: ap, complete: true, priorTouch: 'no' }) === true)
      direct.push({ market: m, rule: parsed, side: pSide, triggersAtScenario })
      directIds.add(m.marketId)
    }
    direct.sort((a, b) => {
      if (sort === 'expiry') return Number(a.market.closeTime) - Number(b.market.closeTime)
      if (a.triggersAtScenario !== b.triggersAtScenario) return a.triggersAtScenario ? -1 : 1
      return Number(a.market.closeTime) - Number(b.market.closeTime)
    })
    return {
      directCandidates: direct,
      researchMarkets: open.filter(m => !directIds.has(m.marketId)),
    }
  }, [ap, cfg.verifiedHedges, exposureInput, markets.data, sort])

  const filterLower = filter.trim().toLowerCase()
  const filteredDirect = directCandidates.filter(c =>
    !filterLower || (c.market.title + c.market.marketId + (c.market.rulesPrimary ?? '')).toLowerCase().includes(filterLower)
  )
  const researchLower = researchFilter.trim().toLowerCase()
  const filteredResearch = researchMarkets.filter(m =>
    !researchLower || (m.title + m.marketId + (m.rulesPrimary ?? '')).toLowerCase().includes(researchLower)
  ).slice(0, 12)

  // Stage 3: Selected market & live analysis
  const isFixture = marketId.startsWith('sample-')
  const selectedSim = isFixture ? simulatedContracts.find(m => m.marketId === marketId) : undefined
  const selectedLive = !isFixture ? directCandidates.find(c => c.market.marketId === marketId) : undefined
  const selectedMarket: Market | undefined = selectedSim ?? (selectedLive ? {
    marketId: selectedLive.market.marketId,
    title: selectedLive.market.title,
    status: String(selectedLive.market.status),
    result: selectedLive.market.result ?? null,
    tradable: selectedLive.market.tradable,
    openTime: String(selectedLive.market.openTime ?? ''),
    closeTime: String(selectedLive.market.closeTime),
    rulesPrimary: selectedLive.market.rulesPrimary ?? '',
    rulesSecondary: selectedLive.market.rulesSecondary ?? undefined,
  } : undefined)
  const selectedRule = selectedSim ? parseRule(selectedSim) : selectedLive?.rule ?? null
  const selectedSide = selectedSim ? 'YES' : selectedLive?.side ?? null

  // Live server-verified analysis for selected live BTC market.
  // Keyed strictly by market identity + position (NOT budget/target/fee/days), so
  // dragging sliders or toggling sizing modes recalculates deterministically in-browser
  // with zero network requests and zero UI flicker.
  const liveAnalysisQuery = (view === 'plan' || view === 'summary') && selectedMarket && !isFixture && cfg.verifiedHedges && activeQty
    ? new URLSearchParams({
      view: 'analysis',
      id: selectedMarket.marketId,
      qty: activeQty,
      side: activeSide,
      budget: '100',
      target: '50',
      days: '1',
      fee: '1',
      r: String(refresh + Math.floor(clock / 4)),
    }).toString()
    : ''
  const observed = useRead<Analysis>(liveAnalysisQuery, { keepPrevious: true })
  // Never leak a previous market's cached book into a newly selected market
  const evidence = observed.data && selectedMarket && observed.data.market.marketId === selectedMarket.marketId ? observed.data : undefined
  const evidenceRefreshing = Boolean(observed.refreshing && evidence)
  const [evidenceReceivedAt, setEvidenceReceivedAt] = useState(0)
  useEffect(() => {
    if (evidence) setEvidenceReceivedAt(Date.now())
  }, [evidence])

  const simHorizon: Horizon = {
    observationStart: now,
    observationEnd: sampleEnd,
    protectStart: now,
    protectEnd: sampleEnd,
    acquired: now,
    expiry: sampleEnd,
    hedgeExit: null,
    cashAvailable: null,
    priorTouch: 'unknown',
  }

  const levels = isFixture && selectedSim
    ? [{ ask: decimal(selectedSim.askStr), size: decimal(selectedSim.depthStr) }]
    : evidence?.levels.map(l => ({ ask: BigInt(l.ask), size: BigInt(l.size) })) ?? []

  const lastAskRef = useRef<{ marketId: string; ask: bigint } | null>(null)
  const [quoteChanged, setQuoteChanged] = useState(false)
  const topAsk = levels[0]?.ask ?? null
  useEffect(() => {
    if (!selectedMarket || isFixture || topAsk === null) {
      lastAskRef.current = null
      setQuoteChanged(false)
      return
    }
    const prev = lastAskRef.current
    if (prev && prev.marketId === selectedMarket.marketId && prev.ask !== topAsk) {
      setQuoteChanged(true)
    } else if (!prev || prev.marketId !== selectedMarket.marketId) {
      setQuoteChanged(false)
    }
    lastAskRef.current = { marketId: selectedMarket.marketId, ask: topAsk }
  }, [selectedMarket, isFixture, topAsk])

  const feeBps = positive(feePct, 2) ?? 100n
  const budgetMicro = positive(budget)
  const budgetMicroRaw = budgetMicro ?? 0n
  const targetNumRaw = sizingMode === 'Budget'
    ? 100
    : Math.min(100, Math.max(0, Number.isFinite(Number(target)) ? Number(target) : 0))
  const targetBps = sizingMode === 'Budget' ? 10000n : positive(target, 2)
  const targetBpsRaw = sizingMode === 'Budget' ? 10000n : (targetBps ?? 0n)

  const liveEligible = Boolean(
    !isFixture &&
    cfg.verifiedHedges &&
    evidence?.result.quality.eligible &&
    evidence.result.quality.reasons.length === 0 &&
    evidence.side === selectedSide &&
    (evidence.market.tradable === true || (evidence.market.tradable === undefined && evidence.market.marketId.startsWith('POLY-')))
  )
  const eligible = (isFixture && Date.now() / 1000 < sampleEnd) || liveEligible
  const asOf = evidence && 'asOf' in evidence.result.indicative ? evidence.result.indicative.asOf : 0
  // Validate server freshness on the server's own clock and browser age via client delta (immune to client clock skew)
  const serverRefMs = evidence?.history?.verifiedAt ?? evidence?.ref?.at ?? (asOf * 1000)
  const fresh = isFixture || (
    asOf > 0 &&
    Number(selectedMarket?.closeTime) > asOf &&
    (!evidence?.history || Math.floor(serverRefMs / 60000) * 60000 <= evidence.history.cutoff + 60000) &&
    (evidenceReceivedAt === 0 || Date.now() - evidenceReceivedAt <= 90_000)
  )

  const triggerLoss = useMemo(() => {
    if (!exposureInput || !selectedRule) return null
    const delta = value(exposureInput, selectedRule.threshold - exposureInput.reference)
    return delta < 0n ? -delta : null
  }, [exposureInput, selectedRule])

  const showLossBasisSelector = Boolean(selectedRule && ap && loss && loss > 0n && triggerLoss && triggerLoss > 0n && selectedRule.threshold !== ap)
  const effectiveLossBasis: LossBasis = showLossBasisSelector ? lossBasis : 'scenario'
  const sizingLoss = effectiveLossBasis === 'trigger' && triggerLoss ? triggerLoss : loss
  const sizingBasisPrice = effectiveLossBasis === 'trigger' && selectedRule ? selectedRule.threshold : ap

  const estResult = exposureInput && selectedMarket && sizingLoss && sizingLoss > 0n && selectedSide && eligible && fresh && budgetMicro && targetBps && targetBps <= 10000n
    ? protectionEstimate({
      market: isFixture ? selectedMarket : evidence!.market,
      position: exposureInput,
      side: selectedSide,
      now: isFixture ? now : evidence!.result.horizon.acquired,
      horizon: isFixture ? simHorizon : evidence!.result.horizon,
      book: { kind: 'indicative', asOf: isFixture ? now : asOf, levels },
      limits: { budget: budgetMicro, targetBps, loss: sizingLoss, minOrder: decimal('5'), maxOrder: null, feeBps },
    })
    : null
  const plan = estResult && 'value' in estResult.indicative ? estResult.indicative.value : null

  const liquidationContext: LiquidationContext = useMemo(() => {
    if (isObserved) {
      return {
        mode: observedAccount?.marginMode ?? 'unknown',
        liquidationPrice: null,
        otherPositionsCount: Math.max(0, (observedAccount?.positionCount ?? 1) - 1),
        hasRestingOrders: (observedAccount?.openOrderCount ?? 0) > 0,
        hasSpotCollateral: (observedAccount?.spotCollateralCount ?? 0) > 0,
        riskState: observedAccount?.riskState ?? null,
        riskTier: observedAccount?.riskTier ?? null,
      }
    }
    return {
      mode: 'simulated',
      liquidationPrice: null,
      simulatedEquityMicro: portfolioMetrics && bank ? (portfolioMetrics.notional * 1000000n) / bank : null,
      simulatedMaintenanceBps: 250n,
    }
  }, [isObserved, observedAccount, portfolioMetrics, bank])

  const effectiveness = exposureInput && selectedRule && selectedSide && ap
    ? evaluateHedgeEffectiveness({
      position: exposureInput,
      rule: selectedRule,
      side: selectedSide,
      adversePrice: ap,
      plan,
      priorTouch: isFixture ? 'unknown' : (evidence?.result.horizon.priorTouch ?? 'unknown'),
      baseEligible: Boolean(eligible && fresh && estResult?.suitable),
      isFixture,
      liquidation: liquidationContext,
    })
    : null

  const liveVerifiedSuitable = Boolean(!isFixture && evidence && eligible && fresh && effectiveness?.isVerifiedScenarioHedge)

  // Clear cached per-market verdicts whenever asset or direction changes
  useEffect(() => { setAssessed({}) }, [activeAsset, activeSide])

  // Record Stage 3 suitability verdicts so Stage 2 reflects verified vs unsuitable status honestly
  useEffect(() => {
    if (view !== 'plan' || !selectedMarket || isFixture || !evidence) return
    const id = selectedMarket.marketId
    const suitable = Boolean(eligible && fresh && effectiveness?.isVerifiedScenarioHedge)
    const summary = suitable
      ? 'Passed Binance history, freshness, liquidity, scenario-trigger, and suitability checks'
      : effectiveness && eligible && fresh && estResult?.suitable
        ? effectiveness.summary
        : plainSuitabilityReason(evidence, !fresh ? 'Indicative book is stale' : undefined)
    setAssessed(prev => {
      const cur = prev[id]
      if (cur && cur.suitable === suitable && cur.summary === summary) return prev
      return { ...prev, [id]: { suitable, summary } }
    })
  }, [view, selectedMarket, isFixture, evidence, eligible, fresh, estResult, effectiveness])

  const depth = levels.reduce((sum, l) => sum + (l.size / 10000n) * 10000n, 0n)
  const capLimits = { budget: depth * 2n, loss: depth, targetBps: 10000n, minOrder: decimal('5'), maxOrder: null, feeBps }
  const capacity = depth > 0n && sizingLoss && sizingLoss > 0n && eligible && fresh ? size(levels, capLimits) : null
  const capCost = capacity ? capacity.cost + capacity.fees : 0n
  const capNet = capacity ? capacity.contracts - capCost : 0n
  const fullTarget = capacity && sizingLoss ? size(levels, { ...capLimits, loss: sizingLoss }) : null
  const fullTargetCostMicro = fullTarget ? fullTarget.cost + fullTarget.fees : null
  const budgetRange = budgetSliderRange(fullTargetCostMicro, budgetMicroRaw, capCost > 0n ? capCost : null)
  const capBps = sizingLoss && sizingLoss > 0n ? capNet * 10000n / sizingLoss : 0n

  const desiredNetMicro = plan
    ? plan.desiredNetPayout
    : sizingLoss && sizingLoss > 0n && targetBpsRaw > 0n
      ? (sizingLoss * targetBpsRaw + 9999n) / 10000n
      : 0n
  const outlayMicro = plan ? plan.cost + plan.fees : 0n
  const contractsMicro = plan ? plan.contracts : 0n
  const attainableNetMicro = contractsMicro > outlayMicro ? contractsMicro - outlayMicro : 0n
  const calcExplanation = sizingLoss && sizingLoss > 0n && selectedSide
    ? describeProtectionConstraint({
      mode: sizingMode,
      lossBasis: effectiveLossBasis,
      classification: effectiveness?.classification,
      lossMicro: sizingLoss,
      desiredNetMicro,
      targetPct: targetNumRaw,
      budgetMicro: budgetMicroRaw,
      outlayMicro,
      contractsMicro,
      attainableNetMicro,
      excessive: Boolean(plan?.excessive),
      minOrderMicro: decimal('5'),
      depthContractsMicro: capacity ? capacity.contracts : (levels.length === 0 ? 0n : null),
      depthNetMicro: capacity ? capNet : null,
      side: selectedSide,
      quoteChanged,
    })
    : null
  const activeSliderVal = sizingMode === 'Coverage'
    ? targetNumRaw
    : Math.min(Number(budgetMicroRaw) / 1e6, budgetRange.max)
  const activeSliderPct = sizingMode === 'Coverage'
    ? targetNumRaw
    : (budgetRange.max > 0 ? Math.min(100, Math.max(0, (activeSliderVal / budgetRange.max) * 100)) : 0)

  const observationPrice = selectedRule?.kind === 'touch' ? positive(extremeInput) : exit
  const pathValid = selectedRule?.kind !== 'touch' || Boolean(observationPrice && exit && (selectedRule.down ? observationPrice <= exit : observationPrice >= exit))
  const customRow = exposureInput && plan && selectedRule && selectedSide && exit && pathValid
    ? scenario(
      exposureInput,
      exit,
      plan,
      outcome(selectedRule, selectedSide, { price: observationPrice, complete: true, priorTouch: isFixture ? 'unknown' : evidence!.result.horizon.priorTouch }),
      'Selected closing price'
    )
    : null
  const win = exposureInput && plan && ap ? scenario(exposureInput, ap, plan, true, 'Conditional win') : null
  const lose = exposureInput && plan && ap ? scenario(exposureInput, ap, plan, false, 'Conditional loss') : null

  const scenarioTriggersMarket = Boolean(
    selectedRule && selectedSide && ap && outcome(selectedRule, selectedSide, { price: ap, complete: true, priorTouch: 'no' }) === true
  )

  const adverseHint = !ap
    ? 'Enter a positive ' + activeAsset + ' price.'
    : down ? 'For a long position, enter a price below the current reference.'
      : 'For a short position, enter a price above the current reference.'

  const inJourney = view === 'position' || view === 'options' || view === 'plan' || view === 'summary'
  const stageNum = view === 'position' ? 1 : view === 'options' ? 2 : view === 'plan' ? 3 : 4

  function openPlanFor(id: string) {
    setMarketId(id)
    setLossBasis('scenario')
    setClosingInput('')
    setExtremeInput('')
    go('plan')
  }

  return (
    <>
      <div className="utility-strip">
        <div className="utility-strip-inner">
          <span className="utility-badge">SOLANA</span>
          <span className="utility-copy">
            Non-custodial perpetual &amp; prediction risk workspace
            <span className="utility-copy-muted">: live mainnet data, execution disabled</span>
          </span>
          <Link href="/about" className="utility-link">
            <span>How it was built</span>
            <PixelArrow color="#36C798" size={10} />
          </Link>
        </div>
      </div>

      <header className={`topbar${view === 'entry' ? ' topbar-entry' : ''}`}>
        <div className="topbar-inner">
          <a
            className="brand"
            href="#entry"
            onClick={ev => { ev.preventDefault(); go('entry') }}
          >
            <img src="/brand-mark.svg" alt="" />
            <span>EventShield</span>
          </a>
          <nav className="topbar-nav" aria-label="Primary navigation">
            <a
              href="#how-it-works"
              onClick={ev => {
                if (view !== 'entry') {
                  ev.preventDefault()
                  go('entry')
                }
              }}
            >
              How it works
            </a>
            <a
              href="#what-it-catches"
              onClick={ev => {
                if (view !== 'entry') {
                  ev.preventDefault()
                  go('entry')
                }
              }}
            >
              What it catches
            </a>
            <Link href="/about">About</Link>
          </nav>
          <div className="header-actions">
            <ThemeToggle />
            <Wallet
              onAccount={accountChanged}
              activityOpen={view === 'wallet'}
              onOpenActivity={() => go(view === 'wallet' ? lastJourneyView : 'wallet')}
            />
          </div>
        </div>
      </header>

      <main className={view === 'entry' ? 'ss-landing-main' : 'workspace'}>
        {/* =================================================================
            ENTRY VIEW — SlopScan open pixel-cloud hero + stacked audit dossier
            ================================================================= */}
        {view === 'entry' && (
          <div className="ss-landing">
            <section className="ss-hero-stage">
              <HeroPixelClouds />
              <div className="ss-hero-inner">
                <h1 className="ss-hero-title">
                  <span>Protect a perpetual trade</span>
                  <br />
                  <span>against a specific price move</span>
                </h1>
                <p className="ss-hero-sub">
                  Stay in your trade. Hedge against the event, not your conviction. Choose a position, model an adverse move, and inspect live Jupiter prediction markets that pay $1 per contract before risking funds.
                </p>
                <div className="ss-hero-actions ss-hero-actions-stack">
                  <button type="button" className="ss-hero-cta" onClick={startSampleFlow}>
                    <span className="ss-cta-tile" aria-hidden="true">
                      <PixelArrow color="#FFFFFF" size={14} />
                    </span>
                    <span className="ss-cta-label">Start with a sample position</span>
                  </button>
                  <button type="button" className="ss-hero-sub-btn" onClick={startWalletFlow}>
                    {owner ? 'Continue with connected wallet →' : 'Connect wallet & load positions →'}
                  </button>
                </div>
              </div>

              {/* 4-Layer 3D Depth-Stacked Manila-Folder Filing Drawer (Exact SlopScan Architecture) */}
              <div className="ss-dossier-wrap">
                {/* Mobile 2x2 tab buttons (mirrors SlopScan mobile drawer switcher) */}
                <div className="ss-mobile-tabs" role="tablist" aria-label="EventShield verification stages">
                  {(
                    [
                      ['position', 'POSITION'],
                      ['options', 'SUITABILITY'],
                      ['sizing', 'SIZING'],
                      ['summary', 'SUMMARY'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={dossierTab === id}
                      className={`ss-mobile-tab${dossierTab === id ? ' active' : ''}`}
                      onClick={() => setDossierTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Desktop 4-layer depth-stacked folders (translateY 0 / 28 / 56 / 84, staggered tabs 24 / 232 / 440 / 646) */}
                <div className="ss-stack-stage">
                  {(
                    [
                      { id: 'position', label: 'POSITION', left: 24 },
                      { id: 'options', label: 'SUITABILITY', left: 232 },
                      { id: 'sizing', label: 'SIZING', left: 440 },
                      { id: 'summary', label: 'SUMMARY', left: 646 },
                    ] as const
                  ).map(folder => {
                    const isActive = dossierTab === folder.id
                    const backOrder = (['position', 'options', 'sizing', 'summary'] as const).filter(
                      k => k !== dossierTab
                    )
                    const backIdx = backOrder.indexOf(folder.id)
                    const ty = isActive ? 84 : backIdx * 28
                    const z = isActive ? 10 : backIdx + 1
                    return (
                      <div
                        key={folder.id}
                        className={`ss-stack-layer${isActive ? ' active' : ''}`}
                        style={{ transform: `translateY(${ty}px)`, zIndex: z }}
                      >
                        <button
                          type="button"
                          aria-pressed={isActive}
                          className={`ss-folder-tab${isActive ? ' active' : ''}`}
                          style={{ left: `${folder.left}px` }}
                          onClick={() => setDossierTab(folder.id)}
                        >
                          <FolderTabBg active={isActive} />
                          <span>{folder.label}</span>
                        </button>
                        <div className="ss-folder-sheet-shell">
                          {isActive && (
                            <div className="ss-audit-sheet">
                              <div className="ss-audit-top">
                                <div className="ss-report-title">
                                  <div className="ss-report-bar">
                                    <span>
                                      {dossierTab === 'position'
                                        ? 'POSITION'
                                        : dossierTab === 'options'
                                          ? 'SUITABILITY'
                                          : dossierTab === 'sizing'
                                            ? 'SIZING'
                                            : 'SUMMARY'}
                                    </span>
                                    <span>CHECK</span>
                                  </div>
                                  <div className="ss-report-sub">
                                    <span>SOLANA MAINNET</span>
                                    <span>REPORT</span>
                                  </div>
                                </div>

                                <div className="ss-score-box">
                                  <span className="ss-score-label">EXECUTION MODE</span>
                                  <div className="ss-score-val">
                                    <strong>READ-ONLY</strong>
                                    <small>/SAFE</small>
                                  </div>
                                  <div className="ss-score-meta">
                                    <span>Live Solana mainnet data</span>
                                    <span>Read-only · Live execution disabled</span>
                                  </div>
                                </div>
                              </div>

                              <div className="ss-audit-divider" />

                              <div className="ss-audit-cols">
                                <div className="ss-wireframe">
                                  <div className="ss-wire-head">
                                    <span className="ss-wire-dots" aria-hidden="true">
                                      <i />
                                      <i />
                                      <i />
                                    </span>
                                    <span className="ss-wire-url">
                                      {dossierTab === 'position'
                                        ? 'phoenix / btc-perp · modeled risk'
                                        : dossierTab === 'options'
                                          ? 'jupiter / prediction-markets · live book'
                                          : dossierTab === 'sizing'
                                            ? 'eventshield / sizing · trigger vs. scenario'
                                            : 'eventshield / summary · unsigned review'}
                                    </span>
                                  </div>

                                  <div className="ss-wire-body">
                                    {dossierTab === 'position' && (
                                      <>
                                        <div className="ss-wire-callout">
                                          <span className="ss-pin">1</span>
                                          <strong>0.25 BTC long · $10,800 exposure</strong>
                                          <p>Modeled −10% drop to $38,880.00 exposes −$1,080.00 in unprotected downside.</p>
                                        </div>
                                        <div className="ss-wire-pills">
                                          <span>Entry &amp; reference independent</span>
                                          <span>Fixed-point micro-USD</span>
                                        </div>
                                      </>
                                    )}
                                    {dossierTab === 'options' && (
                                      <>
                                        <div className="ss-wire-callout">
                                          <span className="ss-pin">2</span>
                                          <strong>BTC closes at or below $40,000.00</strong>
                                          <p>Rule-matched against Binance BTC/USDT candles and live Jupiter order-book depth.</p>
                                        </div>
                                        <div className="ss-wire-pills">
                                          <span>Prior-touch check</span>
                                          <span>Deeper-trigger warning</span>
                                        </div>
                                      </>
                                    )}
                                    {dossierTab === 'sizing' && (
                                      <>
                                        <div className="ss-wire-callout">
                                          <span className="ss-pin">3</span>
                                          <strong>Explicit loss-basis protection sizing</strong>
                                          <p>Offset your selected scenario or the full contract trigger loss without overwriting Stage 1.</p>
                                        </div>
                                        <div className="ss-wire-pills">
                                          <span>Budget or % offset</span>
                                          <span>Order-book depth cap</span>
                                        </div>
                                      </>
                                    )}
                                    {dossierTab === 'summary' && (
                                      <>
                                        <div className="ss-wire-callout">
                                          <span className="ss-pin">4</span>
                                          <strong>Complete simulation receipt</strong>
                                          <p>Compare loss without protection, outcome if YES pays, and worst-case cost before any transaction.</p>
                                        </div>
                                        <div className="ss-wire-pills">
                                          <span>No funds spent</span>
                                          <span>Execution disabled</span>
                                        </div>
                                      </>
                                    )}

                                    <div className="ss-wire-foot">
                                      <button type="button" className="text-link" onClick={startInspectFlow}>
                                        Or inspect a public Phoenix trader address
                                      </button>
                                      {owner && (
                                        <button type="button" className="text-link" onClick={() => go('wallet')}>
                                          View wallet holdings &amp; activity
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="ss-findings">
                                  <div className="ss-findings-head">
                                    <strong>04 VERIFIED CHECKS</strong>
                                    <span>PHOENIX · JUPITER · BINANCE</span>
                                  </div>
                                  <div className="ss-findings-sub">
                                    <span>SCOPE</span>
                                    <span>FIXED-POINT · FAIL-CLOSED · NON-CUSTODIAL</span>
                                  </div>
                                  <ol className="ss-findings-list">
                                    <li>
                                      <span>01</span>
                                      <span>Perpetual exposure &amp; adverse move modeled without floating-point drift</span>
                                      <em>POSITION</em>
                                    </li>
                                    <li>
                                      <span>02</span>
                                      <span>Historical Binance candles block already-touched or unverified markets</span>
                                      <em>CANDLES</em>
                                    </li>
                                    <li>
                                      <span>03</span>
                                      <span>Order-book depth, $5 venue min &amp; explicit trigger vs. scenario basis</span>
                                      <em>SIZING</em>
                                    </li>
                                    <li>
                                      <span>04</span>
                                      <span>Settlement timing vs. Phoenix liquidation disclosed explicitly</span>
                                      <em>SAFETY</em>
                                    </li>
                                  </ol>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Perspective Filing-Cabinet Drawer Base (Exact SlopScan Centerpiece Finish) */}
                <div className="ss-drawer-base" aria-hidden="true">
                  <div className="ss-drawer-plate">EVENTSHIELD · SOLANA MAINNET</div>
                  <div className="ss-drawer-handle" />
                </div>
              </div>
            </section>

            {/* Exact SlopScan "WHAT IT CATCHES" 6-Card 3x2 Bento Grid */}
            <section className="ss-section" id="what-it-catches">
              <div className="ss-section-kicker">
                <PixelKickerIcon />
                <span>WHAT IT CATCHES</span>
              </div>
              <div className="ss-section-head">
                <h2>
                  What breaks a perpetual hedge.{' '}
                  <span className="ss-muted-ink">Math first, then traps.</span>
                </h2>
                <p>
                  EventShield flags the hidden contract details that ruin naive prediction hedges before you risk capital on Solana.
                </p>
              </div>

              <div className="ss-bento-6">
                <article className="ss-bento-card">
                  <span className="ss-bento-tag">TRIGGER GAP</span>
                  <h3>A deeper trigger pays too late</h3>
                  <p>A $25,000 touch contract is directionally aligned with a BTC long, yet pays $0 at a $38,880 adverse scenario.</p>
                  <div className="ss-bento-mock">
                    <div className="ss-bento-box dashed">
                      <span className="ss-pin">1</span>
                      <small>SCENARIO $38,880 vs. TRIGGER $25,000</small>
                      <strong>Conditional only: $0 at scenario</strong>
                    </div>
                  </div>
                </article>

                <article className="ss-bento-card">
                  <span className="ss-bento-tag">TOUCH HISTORY</span>
                  <h3>Already-touched markets cannot protect you</h3>
                  <p>EventShield checks contiguous Binance BTC/USDT historical candles so expired touch conditions fail closed.</p>
                  <div className="ss-bento-mock">
                    <div className="ss-bento-box dashed">
                      <span className="ss-pin">2</span>
                      <small>BINANCE OBSERVATION WINDOW</small>
                      <strong>No prior touch verified</strong>
                    </div>
                  </div>
                </article>

                <article className="ss-bento-card">
                  <span className="ss-bento-tag">LIQUIDITY</span>
                  <h3>Order-book depth caps real coverage</h3>
                  <p>Multiplying a mid price hides thin books. EventShield walks live asks, fees, and the $5 venue minimum.</p>
                  <div className="ss-bento-mock">
                    <div className="ss-bento-box dashed">
                      <span className="ss-pin">3</span>
                      <small>LIVE JUPITER ORDER BOOK</small>
                      <strong>Requested vs. attainable offset</strong>
                    </div>
                  </div>
                </article>

                <article className="ss-bento-card">
                  <span className="ss-bento-tag">LIQUIDATION</span>
                  <h3>Prediction contracts are not margin</h3>
                  <p>Payouts arrive only after settlement and cannot stop an immediate Phoenix perpetual margin call or liquidation.</p>
                  <div className="ss-bento-mock">
                    <div className="ss-bento-box">
                      <small>RISK BOUNDARY</small>
                      <strong>Conditional on position survival</strong>
                    </div>
                  </div>
                </article>

                <article className="ss-bento-card">
                  <span className="ss-bento-tag">LOSS BASIS</span>
                  <h3>Scenario loss and trigger loss stay separate</h3>
                  <p>Switch explicitly between offsetting your Stage 1 scenario or the recalculated contract trigger loss.</p>
                  <div className="ss-bento-mock">
                    <div className="ss-bento-box">
                      <small>EXPLICIT DENOMINATOR</small>
                      <strong>Stage 1 scenario never overwritten</strong>
                    </div>
                  </div>
                </article>

                <article className="ss-bento-card">
                  <span className="ss-bento-tag">NON-CUSTODIAL</span>
                  <h3>Read-only wallet inspection by default</h3>
                  <p>Connect Phantom or Solflare to inspect real Phoenix perps and SPL balances while live execution stays disabled.</p>
                  <div className="ss-bento-mock">
                    <div className="ss-bento-box">
                      <small>EXECUTION SAFEGUARD</small>
                      <strong>0 transactions signed or broadcast</strong>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            {/* Editorial SlopScan "HOW IT WORKS" Section */}
            <section className="ss-section" id="how-it-works">
              <div className="ss-section-kicker">
                <PixelKickerIcon />
                <span>HOW IT WORKS</span>
              </div>
              <div className="ss-section-head">
                <h2>
                  One position in.{' '}
                  <span className="ss-muted-ink">One protection plan out.</span>
                </h2>
                <p>
                  EventShield connects Solana perpetual exposure with Jupiter prediction markets so you see exact hedge costs, limits, and payouts before risking funds.
                </p>
              </div>

              <ol className="ss-cards-3" aria-label="How EventShield works">
                <li className="ss-spec-card">
                  <span className="ss-spec-num">01</span>
                  <h3>Your position</h3>
                  <p>Select a BTC, ETH, or SOL trade or connect Phantom or Solflare read-only to model an adverse price move.</p>
                  <div className="ss-mini-specimen">
                    <span className="ss-pin">1</span>
                    <strong>Sample, Wallet, or Trader</strong>
                    <small>Read-only holdings separate from Phoenix collateral</small>
                  </div>
                </li>
                <li className="ss-spec-card">
                  <span className="ss-spec-num">02</span>
                  <h3>Protection options</h3>
                  <p>Review live rule-matched prediction markets, what must happen to pay, and whether each contract passes suitability checks.</p>
                  <div className="ss-mini-specimen">
                    <span className="ss-pin">2</span>
                    <strong>Fail-closed verification</strong>
                    <small>Binance touch history + live Jupiter order-book depth</small>
                  </div>
                </li>
                <li className="ss-spec-card">
                  <span className="ss-spec-num">03</span>
                  <h3>Your protection plan</h3>
                  <p>Size by budget or desired loss offset, compare scenario vs. trigger basis, and inspect protected vs. unprotected outcomes.</p>
                  <div className="ss-mini-specimen">
                    <span className="ss-pin">3</span>
                    <strong>Deterministic payout math</strong>
                    <small>Explicit liquidation and settlement boundaries</small>
                  </div>
                </li>
              </ol>
            </section>
          </div>
        )}

        {/* =================================================================
            3-STAGE PRIMARY JOURNEY STEPPER & STICKY POSITION SUMMARY
            ================================================================= */}
        {inJourney && (
          <>
            <nav className="stepper" aria-label="Protection journey">
              <button
                type="button"
                className={stageNum === 1 ? 'step-btn current' : stageNum > 1 ? 'step-btn done' : 'step-btn'}
                aria-current={stageNum === 1 ? 'step' : undefined}
                onClick={() => go('position')}
              >
                <span className="step-num">1</span>
                <span>Your position</span>
              </button>
              <button
                type="button"
                className={stageNum === 2 ? 'step-btn current' : stageNum > 2 ? 'step-btn done' : 'step-btn'}
                aria-current={stageNum === 2 ? 'step' : undefined}
                disabled={!validPosition}
                onClick={() => go('options')}
              >
                <span className="step-num">2</span>
                <span>Protection options</span>
              </button>
              <button
                type="button"
                className={stageNum === 3 ? 'step-btn current' : stageNum > 3 ? 'step-btn done' : 'step-btn'}
                aria-current={stageNum === 3 ? 'step' : undefined}
                disabled={!validPosition || !selectedMarket}
                onClick={() => go('plan')}
              >
                <span className="step-num">3</span>
                <span>Your protection plan</span>
              </button>
            </nav>

            {stageNum > 1 && validPosition && (
              <div className="position-bar" role="region" aria-label="Active position summary">
                <div className="position-bar-main">
                  <span className={isObserved ? 'status-chip live' : 'status-chip sim'}>
                    {isObserved ? 'Observed wallet position' : 'Simulated position'}
                  </span>
                  <strong>{activeQty} {activeAsset} {activeSide}</strong>
                  <span className="pos-sep">·</span>
                  <span>{portfolioMetrics ? money(portfolioMetrics.notional) : '-'} exposure</span>
                  <span className="pos-sep">·</span>
                  <span>
                    If {activeAsset} {down ? 'falls' : 'rises'} to <b>{money(ap)}</b>: <b className="loss-inline">−{money(loss)}</b>
                  </span>
                </div>
                <button type="button" className="secondary small-btn" onClick={() => go('position')}>
                  Edit position
                </button>
              </div>
            )}
          </>
        )}

        {/* =================================================================
            STAGE 1 — YOUR POSITION
            ================================================================= */}
        {view === 'position' && (
          <div className="stage-stack">
            <div className="stage-head">
              <div>
                <small className="eyebrow">STAGE 1 OF 3</small>
                <h1>Your position &amp; risk scenario</h1>
              </div>
              <div className="source-switch" role="group" aria-label="Position source">
                <button
                  type="button"
                  aria-pressed={sourceMode === 'sample'}
                  onClick={() => { setSourceMode('sample'); setPositionKey('') }}
                >
                  Sample / What-if
                </button>
                <button
                  type="button"
                  aria-pressed={sourceMode === 'wallet'}
                  onClick={startWalletFlow}
                >
                  My wallet
                </button>
                <button
                  type="button"
                  aria-pressed={sourceMode === 'inspect'}
                  onClick={() => { setSourceMode('inspect'); setPositionKey('') }}
                >
                  Inspect trader
                </button>
              </div>
            </div>

            {/* Public Trader Inspection Input */}
            {sourceMode === 'inspect' && (
              <section className="card">
                <h2>Inspect a public Phoenix trader</h2>
                <p className="subtle">Enter any Solana public authority to load their read-only Phoenix perpetual positions.</p>
                <div className="controls">
                  <label>
                    Public trader authority
                    <input value={authority} onChange={ev => setAuthority(ev.target.value)} placeholder="Solana public address" />
                  </label>
                </div>
                <div className="btn-row">
                  <button type="button" className="primary" onClick={() => setInspection(authority)}>
                    Load positions
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const addr = 'BJsbrDPdpxvzP35TYJ7gmrcumqxVSqwDeEb4Gg3aV4Ax'
                      setAuthority(addr)
                      setInspection(addr)
                    }}
                  >
                    Use public example
                  </button>
                </div>
              </section>
            )}

            {/* Connected Wallet Holdings + Phoenix Perpetual Positions */}
            {sourceMode === 'wallet' && owner && (
              <WalletHoldings
                owner={owner}
                balances={balances.data}
                balancesError={balances.error}
                predictionCount={positions.data?.data.length}
                predictionError={positions.error}
              />
            )}

            {sourceMode !== 'sample' && (
              <section className="card">
                <div className="card-head">
                  <div>
                    <h2>Phoenix perpetual positions · {sourceMode === 'wallet' ? 'Connected wallet' : 'Read-only inspection'}</h2>
                    {trader.data && <p className="subtle">Verified at slot {trader.data.slot}</p>}
                  </div>
                  <button type="button" className="secondary small-btn" onClick={() => setRefresh(x => x + 1)}>
                    ↻ Refresh
                  </button>
                </div>

                {!person ? (
                  <div>
                    <p className="subtle">
                      {sourceMode === 'wallet'
                        ? 'Connect Phantom or Solflare to check for open Phoenix perpetual positions.'
                        : 'Enter a public trader authority above to inspect positions.'}
                    </p>
                    {sourceMode === 'wallet' && (
                      <div className="btn-row">
                        <button type="button" className="primary" onClick={openPicker}>Connect wallet</button>
                        <button type="button" className="secondary" onClick={startSampleFlow}>Use a sample position instead</button>
                      </div>
                    )}
                  </div>
                ) : trader.error ? (
                  <p role="alert" className="warning">{trader.error}</p>
                ) : !trader.data ? (
                  <p className="subtle">Loading Phoenix trader state…</p>
                ) : allPositions.length === 0 ? (
                  <div className="empty-state-box">
                    <p><strong>No active Phoenix perpetual positions found for this wallet.</strong></p>
                    <p className="subtle">
                      Your wallet holdings above are real on-chain balances. EventShield never presents a hypothetical trade as an actual holding. Start a clearly labeled what-if scenario below to explore protection.
                    </p>
                    <div className="btn-row">
                      <button type="button" className="primary" onClick={startSampleFlow}>
                        Start a manual what-if position →
                      </button>
                    </div>
                    {sourceMode === 'wallet' && owner && (
                      <details className="advanced-setup">
                        <summary>Advanced: Phoenix account registration inspection</summary>
                        <p className="subtle">Inspect unsigned Phoenix trader registration terms. Live execution remains disabled.</p>
                        <CollateralReview owner={owner} />
                      </details>
                    )}
                  </div>
                ) : (
                  <div className="position-picker">
                    <p className="subtle">Select the real Phoenix position you want to protect:</p>
                    {trader.data.accounts.map(acc => (
                      <div key={acc.index} className="subaccount-block">
                        <small>
                          Subaccount {acc.index} · Collateral equity {acc.equity?.ui ?? 'unavailable'} · Withdrawable {acc.withdrawable?.ui ?? 'unavailable'}
                        </small>
                        <div className="position-cards">
                          {acc.positions.map(row => {
                            const key = acc.index + '-' + row.source.symbol
                            const active = positionKey === key
                            return (
                              <button
                                key={key}
                                type="button"
                                className={active ? 'pos-select-card active' : 'pos-select-card'}
                                aria-pressed={active}
                                onClick={() => {
                                  setPositionKey(key)
                                  setManualRef(null)
                                  setEntryInput(null)
                                  setAdverseInput('')
                                  setMarketId('')
                                }}
                              >
                                <strong>{row.source.symbol} · {row.normalized?.units ?? row.source.basePositionLots + ' lots'}</strong>
                                <span>Notional {usd(row.normalized?.notional)} · Unrealized PnL {usd(row.normalized?.unrealized)}</span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Simulated / What-If Position Form */}
            {sourceMode === 'sample' && (
              <section className="card">
                <div className="status-row">
                  <span className="status-chip sim">Simulated position</span>
                  <span className={ref.data && !manualRef ? 'status-chip live' : 'status-chip sim'}>
                    {manualRef ? 'Custom reference price' : ref.data ? 'Live Phoenix ' + activeAsset + ' price' : 'Simulated fallback price'}
                  </span>
                  <span className="status-chip warn">No wallet required · Execution disabled</span>
                </div>
                <h2>Define your position</h2>
                <p className="subtle">
                  A perpetual trade gains or loses as {activeAsset} moves. Choose your asset, direction, and size below.
                </p>

                <div className="controls">
                  <label>
                    Asset
                    <select
                      aria-label="Asset"
                      value={asset}
                      onChange={ev => switchAsset(ev.target.value as SupportedAsset)}
                    >
                      <option value="BTC">BTC: Live Phoenix + Verified Jupiter hedges</option>
                      <option value="ETH">ETH: Live Phoenix risk simulation</option>
                      <option value="SOL">SOL: Live Phoenix risk simulation</option>
                    </select>
                  </label>
                  <label>
                    Direction
                    <select
                      aria-label="Direction"
                      value={side}
                      onChange={ev => {
                        setSide(ev.target.value as 'long' | 'short')
                        setAdverseInput('')
                        setClosingInput('')
                        setMarketId('')
                      }}
                    >
                      <option value="long">Long (loses if price falls)</option>
                      <option value="short">Short (loses if price rises)</option>
                    </select>
                  </label>
                  <label>
                    Position size ({asset})
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={qty}
                      onChange={ev => setQty(ev.target.value)}
                    />
                  </label>
                </div>

                <div className="presets-inline">
                  <span className="subtle">Quick size:</span>
                  {ASSET_CONFIG[asset].presets.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      className={qty === preset ? 'chip-btn active' : 'chip-btn'}
                      onClick={() => setQty(preset)}
                    >
                      {preset} {asset}
                    </button>
                  ))}
                </div>

                {!cfg.verifiedHedges && (
                  <p className="warning">
                    <strong>{asset} risk simulation mode:</strong> Live Phoenix {asset} pricing is used to calculate exposure and scenario loss. Verified direct Jupiter prediction hedges are currently BTC-only; Stage 2 will provide clearly labeled simulated {asset} practice contracts.
                  </p>
                )}

                <details className="subtle-details">
                  <summary>Entry price, custom reference &amp; leverage assumptions</summary>
                  <p className="subtle">
                    <strong>Entry price</strong> is the price where you opened the trade (for your existing P&amp;L). <strong>Reference price</strong> is the current market price. EventShield models forward risk and sizes protection from the reference price.
                  </p>
                  <div className="controls">
                    <label>
                      Entry price (USD)
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={entry}
                        onChange={ev => setEntryInput(ev.target.value)}
                      />
                    </label>
                    <label>
                      Reference price (USD)
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={reference}
                        onChange={ev => {
                          if (entryInput === null) setEntryInput(observedEntryPrice || liveRefDefault)
                          setManualRef(ev.target.value)
                        }}
                      />
                    </label>
                    <label>
                      Assumed leverage
                      <span className="input-suffix-box">
                        <span className="input-sizer">
                          <span className="input-sizer-mirror" aria-hidden="true">{leverage || '0'}</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            aria-label="Assumed leverage"
                            min="1"
                            step="any"
                            value={leverage}
                            onChange={ev => setLeverage(ev.target.value)}
                          />
                        </span>
                        <span className="input-suffix" aria-hidden="true">x</span>
                      </span>
                    </label>
                  </div>
                  <p className="subtle">
                    Assumed initial margin {portfolioMetrics && bank ? money(portfolioMetrics.notional * 1000000n / bank) : 'unknown'}. Perpetual losses can exceed margin; liquidation depends on actual account collateral.
                  </p>
                </details>
              </section>
            )}

            {/* Adverse Price Scenario + Modeled Loss (shown whenever a valid simulated OR real position exists) */}
            {(sourceMode === 'sample' || isObserved) && (
              <section className="card">
                <h2>What price move worries you?</h2>
                <p className="subtle">
                  Select an adverse move from the current {activeAsset} reference ({money(r)}
                  {ref.data && !manualRef ? ' · observed ' + new Date(ref.data.at).toLocaleTimeString() : ''}).
                </p>

                <div className="presets">
                  {[2, 5, 8, 10, 20].map(n => (
                    <button
                      type="button"
                      key={n}
                      className={Math.abs(pct - n) < 0.05 ? 'chip-btn active' : 'chip-btn'}
                      aria-pressed={Math.abs(pct - n) < 0.05}
                      onClick={() => selectMove(n)}
                    >
                      {down ? '−' : '+'}{n}%
                    </button>
                  ))}
                </div>

                <div className="scenario-inputs">
                  <label>
                    Adverse move (% {down ? 'drop' : 'rally'})
                    <input
                      type="range"
                      min="0.5"
                      max={Math.max(25, Math.ceil(pct))}
                      step="0.5"
                      value={Math.max(0.5, pct)}
                      onChange={ev => selectMove(Number(ev.target.value))}
                    />
                  </label>
                  <label>
                    Adverse {activeAsset} price (USD)
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={adversePrice}
                      onChange={ev => setAdverseInput(ev.target.value)}
                    />
                  </label>
                </div>

                <div className="trade-banner">
                  <div>
                    <small>{isObserved ? 'Your observed' : 'Your simulated'} {activeAsset} {activeSide}</small>
                    <b>{portfolioMetrics ? money(portfolioMetrics.notional) : '-'} exposure</b>
                    <span>{activeQty || '-'} {activeAsset} · Reference {money(r)}</span>
                  </div>
                  <div>
                    <small>If {activeAsset} {down ? 'falls' : 'rises'} to {money(ap)}</small>
                    <b>{loss && loss > 0n ? '−' + money(loss) + ' modeled loss' : adverseHint}</b>
                    <span>{loss && loss > 0n ? 'Potential unprotected loss from current reference' : 'Enter an adverse price to continue'}</span>
                  </div>
                </div>

                <div className="stage-footer">
                  <button
                    type="button"
                    className="primary primary-lg"
                    disabled={!validPosition}
                    onClick={() => {
                      setAnchor(Number(reference) || cfg.fallbackPrice)
                      go('options')
                    }}
                  >
                    Find protection options →
                  </button>
                </div>
              </section>
            )}
          </div>
        )}

        {/* =================================================================
            STAGE 2 — PROTECTION OPTIONS
            ================================================================= */}
        {view === 'options' && (
          <div className="stage-stack">
            <div className="stage-head">
              <div>
                <small className="eyebrow">STAGE 2 OF 3</small>
                <h1>
                  You&apos;re {isObserved ? 'holding' : 'modeling'} a {activeAsset} {activeSide}.
                </h1>
                <p className="lead-sub">
                  Here are prediction markets that may help protect against {activeAsset} {down ? 'falling' : 'rising'} to {money(ap)} (−{money(loss)} modeled loss).
                </p>
              </div>
              <button type="button" className="secondary small-btn" onClick={() => setRefresh(x => x + 1)}>
                ↻ Refresh markets
              </button>
            </div>

            {/* Direct BTC Hedge Candidates (Live Jupiter — verified in Stage 3) */}
            {cfg.verifiedHedges ? (
              <section className="card">
                <div className="card-head">
                  <div>
                    <h2>Direct BTC hedge candidates ({down ? 'Downside' : 'Upside'})</h2>
                    <p className="subtle">
                      Live open Jupiter markets with BTC/USDT price rules aligned with your {activeSide}. A contract is labeled a <strong>Scenario-compatible hedge</strong> only after it passes Binance observation history, live order-book depth, scenario-trigger compatibility, and liquidation-risk checks in Stage 3.
                    </p>
                  </div>
                  <span className="status-chip sim">Rule-matched listings · Checks run next</span>
                </div>

                <div className="controls">
                  <label>
                    Sort options
                    <select value={sort} onChange={ev => setSort(ev.target.value as 'match' | 'expiry')}>
                      <option value="match">Best match for scenario</option>
                      <option value="expiry">Soonest expiry</option>
                    </select>
                  </label>
                  <label>
                    Filter candidates
                    <input
                      placeholder="Search price threshold or title"
                      value={filter}
                      onChange={ev => setFilter(ev.target.value)}
                    />
                  </label>
                </div>

                {markets.error && <p role="alert" className="warning">{markets.error}</p>}
                {!markets.data && !markets.error && <p className="subtle">Loading live Jupiter markets…</p>}

                {markets.data && filteredDirect.length === 0 && (
                  <div className="empty-state-box">
                    <p><strong>No live BTC market matches this exact direction and filter right now.</strong></p>
                    <p className="subtle">
                      EventShield only lists live markets whose exact Binance BTC/USDT price rules align with your position. You can adjust your position or explore a clearly labeled simulated practice contract below.
                    </p>
                    <div className="btn-row">
                      {filter && <button type="button" className="secondary" onClick={() => setFilter('')}>Clear filter</button>}
                      <button type="button" className="secondary" onClick={() => go('position')}>← Adjust position &amp; scenario</button>
                    </div>
                  </div>
                )}

                <div className="market-grid">
                  {filteredDirect.map(({ market: m, rule, side: mSide, triggersAtScenario }) => {
                    const rawQuote = mSide === 'YES' ? m.pricing?.buyYesPriceUsd : m.pricing?.buyNoPriceUsd
                    const quoteMicro = rawQuote && /^\d+$/.test(rawQuote) ? BigInt(rawQuote) : null
                    const netPerContract = quoteMicro !== null && quoteMicro < 1_000_000n ? 1_000_000n - quoteMicro : null
                    const verdict = assessed[m.marketId]
                    return (
                      <article key={m.marketId} className="market-card">
                        <div className="market-card-top">
                          <div>
                            <div className="status-row">
                              {verdict ? (
                                <span className={verdict.suitable ? 'status-chip live' : 'status-chip warn'}>
                                  {verdict.suitable ? 'Scenario-compatible hedge' : 'Unsuitable: not a verified hedge'}
                                </span>
                              ) : (
                                <span className="status-chip sim">Suitability check runs next</span>
                              )}
                              <span className={triggersAtScenario ? 'status-chip live' : 'status-chip sim'}>
                                {triggersAtScenario ? 'Pays at your scenario price' : 'Triggers at ' + money(rule.threshold)}
                              </span>
                              <span className="status-chip sim">
                                {rule.kind === 'touch' ? 'Touch market' : 'At expiry'} · Buy {mSide}
                              </span>
                            </div>
                            <h3>{formatMarketHeadline(m.title, rule, 'BTC')}</h3>
                          </div>
                          <div className="market-price">
                            <small>Indicative buy price</small>
                            <b>{quoteMicro !== null ? money(quoteMicro) : 'Check depth'}</b>
                          </div>
                        </div>

                        <dl className="market-facts">
                          <div>
                            <dt>What must happen to pay</dt>
                            <dd>{explainTrigger(rule, mSide, Number(m.closeTime), 'BTC')}</dd>
                          </div>
                          <div>
                            <dt>Why it&apos;s relevant</dt>
                            <dd>
                              {triggersAtScenario
                                ? 'Directly aligned with your BTC ' + activeSide + ': this contract pays $1 per contract if BTC reaches your ' + money(ap) + ' scenario.'
                                : 'Directionally aligned with your BTC ' + activeSide + ', but requires BTC to reach ' + money(rule.threshold) + ' (beyond your current ' + money(ap) + ' scenario).'}
                            </dd>
                          </div>
                          <div>
                            <dt>Indicative cost &amp; payout</dt>
                            <dd>
                              {quoteMicro !== null && netPerContract !== null
                                ? 'Listed at ' + money(quoteMicro) + ' per contract (potential ' + money(netPerContract) + ' net gain per contract before fees). Exact liquidity and $5 minimum checked next.'
                                : 'Live order-book depth, exact cost, and $5 minimum will be checked when you evaluate this hedge.'}
                            </dd>
                          </div>
                          <div>
                            <dt>Eligibility checks</dt>
                            <dd>
                              {verdict ? verdict.summary : 'BTC price rule matched · Binance observation history, live depth & suitability verified in Stage 3.'}{' '}
                              <small className="muted-id">ID: {m.marketId}</small>
                            </dd>
                          </div>
                        </dl>

                        <div className="market-card-actions">
                          <button type="button" className="primary" onClick={() => openPlanFor(m.marketId)}>
                            {verdict && !verdict.suitable ? 'Review why unsuitable →' : 'Evaluate this hedge →'}
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            ) : (
              <section className="card">
                <div className="status-row">
                  <span className="status-chip warn">BTC-only verified hedges</span>
                  <span className="status-chip sim">{activeAsset} risk simulation mode</span>
                </div>
                <h2>Live verified {activeAsset} hedges are not yet supported</h2>
                <p className="subtle">
                  EventShield uses live Phoenix prices for your {activeAsset} exposure, while verified direct Jupiter hedges and historical touch verification are currently BTC-only. You can practice sizing with simulated {activeAsset} contracts below, or switch back to BTC for live Jupiter markets.
                </p>
                <div className="btn-row">
                  <button type="button" className="secondary" onClick={() => { switchAsset('BTC'); go('position') }}>
                    Switch to BTC for live markets
                  </button>
                </div>
              </section>
            )}

            {/* Simulated Practice Contracts (Always clearly separated & badged) */}
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>{cfg.verifiedHedges ? 'Or practice with a simulated BTC contract' : 'Simulated ' + activeAsset + ' practice contracts'}</h2>
                  <p className="subtle">
                    Use these simulated examples to learn how budget, target offset, and contract depth work, without relying on a live order book.
                  </p>
                </div>
                <span className="status-chip sim">Simulated practice · Not a live market</span>
              </div>

              <div className="market-grid">
                {simulatedContracts.map(m => {
                  const simRule = parseRule(m)!
                  const paysAtScenario = Boolean(ap && outcome(simRule, 'YES', { price: ap, complete: true, priorTouch: 'no' }) === true)
                  return (
                    <article key={m.marketId} className="market-card sim-card">
                      <div className="market-card-top">
                        <div>
                          <div className="status-row">
                            <span className="status-chip sim">Simulated practice contract</span>
                            <span className={paysAtScenario ? 'status-chip live' : 'status-chip sim'}>
                              {paysAtScenario ? 'Pays at your scenario price' : 'Requires a larger move'}
                            </span>
                          </div>
                          <h3>{m.title}</h3>
                        </div>
                        <div className="market-price">
                          <small>Simulated price</small>
                          <b>${m.askStr} / contract</b>
                        </div>
                      </div>
                      <dl className="market-facts">
                        <div>
                          <dt>What must happen to pay</dt>
                          <dd>{m.displayRules}</dd>
                        </div>
                        <div>
                          <dt>Assumed liquidity</dt>
                          <dd>{Number(m.depthStr).toLocaleString('en-US')} contracts at ${m.askStr} (hypothetical practice book; ends {formatDate(sampleEnd)}).</dd>
                        </div>
                      </dl>
                      <div className="market-card-actions">
                        <button type="button" className="secondary-strong" onClick={() => openPlanFor(m.marketId)}>
                          Practice with this contract →
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>

            {/* Research-Only Markets (Clearly separated, collapsed by default to eliminate clutter) */}
            {cfg.verifiedHedges && (
              <section className="card">
                <details>
                  <summary className="research-summary">
                    <span>Other open Jupiter markets to explore ({researchMarkets.length})</span>
                    <span className="research-badge">Research only: not a verified hedge</span>
                  </summary>
                  <p className="subtle">
                    Real open Jupiter markets covering broader crypto or macro catalysts. Their protective relationship to your perpetual position has <strong>not</strong> been mathematically or historically verified, so EventShield does not calculate hedge coverage for them.
                  </p>
                  <div className="controls">
                    <label>
                      Filter research-only markets
                      <input
                        placeholder="Search macro or catalyst markets"
                        value={researchFilter}
                        onChange={ev => setResearchFilter(ev.target.value)}
                      />
                    </label>
                  </div>
                  {filteredResearch.length === 0 ? (
                    <p className="subtle">No additional open markets match this filter.</p>
                  ) : (
                    <div className="research-list">
                      {filteredResearch.map(m => (
                        <details key={m.marketId} className="research-item">
                          <summary>
                            <span>{m.title}</span>
                            <span className="research-badge">Research only</span>
                          </summary>
                          <p className="subtle">{m.rulesPrimary ?? 'Resolution rules provided by Jupiter Prediction Markets.'}</p>
                          <p className="subtle">
                            Research only: not a verified hedge. Market ID: <code>{m.marketId}</code>
                          </p>
                        </details>
                      ))}
                    </div>
                  )}
                </details>
              </section>
            )}
          </div>
        )}

        {/* =================================================================
            STAGE 3 — YOUR PROTECTION PLAN
            ================================================================= */}
        {view === 'plan' && (
          <div className="stage-stack">
            <div className="stage-head">
              <div>
                <small className="eyebrow">STAGE 3 OF 3</small>
                <h1>Your protection plan</h1>
              </div>
              <button type="button" className="secondary small-btn" onClick={() => go('options')}>
                ← Choose another market
              </button>
            </div>

            {!selectedMarket ? (
              <section className="card">
                <h2>No market selected yet</h2>
                <p className="subtle">Pick a verified live BTC hedge or simulated practice contract to build your protection plan.</p>
                <button type="button" className="primary" onClick={() => go('options')}>
                  Browse protection options →
                </button>
              </section>
            ) : (
              <>
                {/* Selected Market Header & Status */}
                <section className="card">
                  <div className="status-row">
                    <span className={isObserved ? 'status-chip live' : 'status-chip sim'}>
                      {isObserved ? 'Observed wallet position' : 'Simulated position'}
                    </span>
                    <span className={
                      isFixture
                        ? 'status-chip sim'
                        : !evidence
                          ? 'status-chip sim'
                          : effectiveness?.badgeTone === 'live'
                            ? 'status-chip live'
                            : 'status-chip warn'
                    }>
                      {isFixture
                        ? 'Simulated practice contract: not a live hedge'
                        : !evidence
                          ? 'Checking suitability & live book…'
                          : effectiveness?.badgeLabel ?? (liveVerifiedSuitable ? 'Scenario-compatible hedge · Live indicative book' : 'Unsuitable: not a verified hedge')}
                    </span>
                    <span className="status-chip warn">Hypothetical outcome · Execution disabled</span>
                    {evidenceRefreshing && <span className="status-chip sim" role="status">Updating live book…</span>}
                    {!isFixture && evidence && eligible && !fresh && <span className="status-chip warn" role="status">Quote stale: tap Refresh</span>}
                  </div>

                  <div className="plan-market-head">
                    <div>
                      <h2>{formatMarketHeadline(selectedMarket.title, selectedRule, activeAsset)}</h2>
                      <p className="subtle">
                        <strong>Buy {selectedSide ?? '-'}</strong>
                        {' · '}
                        {levels[0] ? money(levels[0].ask) + ' per contract' : evidence ? 'No active ask' : 'Checking order book…'}
                        {' · '}
                        {selectedRule?.kind === 'touch' ? 'Touch market' : 'At expiry'}
                        {' · Ends '}
                        {formatDate(Number(selectedMarket.closeTime))}
                      </p>
                    </div>
                    {!isFixture && (
                      <button type="button" className="secondary small-btn" onClick={() => setRefresh(x => x + 1)}>
                        ↻ Refresh quote
                      </button>
                    )}
                  </div>

                  {selectedRule && selectedSide && !scenarioTriggersMarket && (
                    <div className="info-banner" role="note">
                      <p>
                        <strong>Your modeled scenario does not reach this contract&apos;s trigger.</strong>{' '}
                        {activeAsset} would need to {selectedRule.kind === 'touch' ? 'touch' : selectedRule.down ? 'close at or below' : 'close at or above'} {money(selectedRule.threshold)} for this contract&apos;s {selectedSide} condition to be satisfied. The protection shown is conditional on the market paying out.
                      </p>
                      <button
                        type="button"
                        className="secondary small-btn"
                        onClick={() => {
                          setAdverseInput(String(Number(selectedRule.threshold) / 1e6))
                          setClosingInput('')
                        }}
                      >
                        Set scenario to {money(selectedRule.threshold)}
                      </button>
                    </div>
                  )}

                  <details className="subtle-details">
                    <summary>Resolution rules, verification &amp; order-book depth</summary>
                    <p className="subtle">
                      {'displayRules' in (selectedSim ?? {}) ? (selectedSim as { displayRules: string }).displayRules : selectedMarket.rulesPrimary}
                    </p>
                    {!isFixture && evidence?.history && (
                      <p className="subtle">
                        Observation history: <strong>{evidence.history.state}</strong>
                        {evidence.history.reason ? ' · ' + evidence.history.reason : ''}
                        {' · Verified through ' + new Date(evidence.history.cutoff).toLocaleString()}
                      </p>
                    )}
                    {levels.length > 0 ? (
                      <p className="subtle">
                        Order-book depth: {levels.map(l => money(l.ask) + ' × ' + Number(l.size) / 1e6 + ' contracts').join(' · ')}
                      </p>
                    ) : (
                      <p className="subtle">No buy-side liquidity levels returned.</p>
                    )}
                    {!isFixture && <p className="subtle">Market ID: <code>{selectedMarket.marketId}</code></p>}
                  </details>
                </section>

                {/* Live Eligibility Gate — Clear, helpful explanation if unsuitable */}
                {!isFixture && (!evidence || !eligible || !fresh) ? (
                  <section className="card">
                    {!evidence && !observed.error ? (
                      <p className="subtle">Checking live order-book depth and Binance historical eligibility…</p>
                    ) : (
                      <div className="unsuitable-box">
                        <span className="status-chip warn">Not suitable for protection</span>
                        <h2>This contract cannot be certified as a reliable hedge right now</h2>
                        <p>{plainSuitabilityReason(evidence, observed.error || (!fresh ? 'Indicative order book is stale. Refresh to check current depth.' : undefined))}</p>
                        {evidence?.result.quality.reasons.length ? (
                          <ul className="reason-list">
                            {evidence.result.quality.reasons.map(reasonText => <li key={reasonText}>{reasonText}</li>)}
                          </ul>
                        ) : null}
                        <div className="btn-row">
                          <button type="button" className="primary" onClick={() => go('options')}>
                            ← Choose another market
                          </button>
                          <button type="button" className="secondary" onClick={() => setRefresh(x => x + 1)}>
                            ↻ Re-check live book
                          </button>
                          <button type="button" className="secondary" onClick={() => go('position')}>
                            Edit position &amp; scenario
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                ) : (
                  <>
                    {/* Unified Stage 3 Protection Calculator: Mode Switch + Prominent Slider + 2x2 Summary Cards + Outcomes */}
                    <section className="card">
                      <h2>Size your protection</h2>
                      <p className="subtle">
                        Choose how you want to think about sizing: both modes use the exact same order-book calculation.
                      </p>

                      {showLossBasisSelector && selectedRule && triggerLoss && loss && ap && (
                        <div className="basis-section">
                          <h3 className="basis-heading">What loss do you want to offset?</h3>
                          <p className="subtle">
                            Your selected scenario ({money(ap)}) and this contract&apos;s trigger ({money(selectedRule.threshold)}) produce different modeled losses. Switching here changes sizing without overwriting your Stage 1 scenario.
                          </p>
                          <div className="sizing-modes" role="radiogroup" aria-label="What loss do you want to offset">
                            <button
                              type="button"
                              className={effectiveLossBasis === 'scenario' ? 'sizing-card active' : 'sizing-card'}
                              aria-pressed={effectiveLossBasis === 'scenario'}
                              onClick={() => setLossBasis('scenario')}
                            >
                              <strong>My selected adverse scenario</strong>
                              <b className="basis-figure">{money(loss)} modeled loss at {money(ap)}</b>
                              <span>
                                {scenarioTriggersMarket
                                  ? `This contract's condition can pay at ${money(ap)}, subject to resolution and settlement.`
                                  : `Does not trigger at ${money(ap)} (requires ${money(selectedRule.threshold)}). This contract cannot effectively hedge this scenario alone.`}
                              </span>
                            </button>
                            <button
                              type="button"
                              className={effectiveLossBasis === 'trigger' ? 'sizing-card active' : 'sizing-card'}
                              aria-pressed={effectiveLossBasis === 'trigger'}
                              onClick={() => setLossBasis('trigger')}
                            >
                              <strong>The prediction contract&apos;s trigger</strong>
                              <b className="basis-figure">{money(triggerLoss)} theoretical loss at {money(selectedRule.threshold)}</b>
                              <span>
                                {effectiveness?.liquidation.status === 'precedes_trigger' || effectiveness?.liquidation.status === 'simulated_precedes_trigger'
                                  ? `Position may be liquidated before ${money(selectedRule.threshold)}${effectiveness.liquidation.boundaryPrice ? ` (modeled boundary ~${money(effectiveness.liquidation.boundaryPrice)})` : ''}. Theoretical outcomes are conditional on position survival.`
                                  : effectiveness?.liquidation.status === 'unknown' || effectiveness?.liquidation.status === 'cross_margin_uncertain'
                                    ? `Liquidation risk unknown before ${money(selectedRule.threshold)}. Theoretical outcomes are conditional on position survival.`
                                    : `Explore 25%, 50%, 75%, or 100% coverage of this recalculated loss, conditional on position survival and settlement.`}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="sizing-modes" role="radiogroup" aria-label="Sizing method">
                        <button
                          type="button"
                          className={sizingMode === 'Budget' ? 'sizing-card active' : 'sizing-card'}
                          aria-pressed={sizingMode === 'Budget'}
                          onClick={() => setSizingMode('Budget')}
                        >
                          <strong>I have a protection budget</strong>
                          <span>Set the maximum USD you&apos;re willing to spend on this hedge.</span>
                        </button>
                        <button
                          type="button"
                          className={sizingMode === 'Coverage' ? 'sizing-card active' : 'sizing-card'}
                          aria-pressed={sizingMode === 'Coverage'}
                          onClick={() => setSizingMode('Coverage')}
                        >
                          <strong>I want to cover part of my potential loss</strong>
                          <span>Pick what % of your −{money(sizingLoss)} {effectiveLossBasis === 'trigger' ? 'theoretical trigger' : 'modeled'} loss you want offset.</span>
                        </button>
                      </div>

                      <div className="calc-panel">
                        <div className="calc-head">
                          <span className="calc-title">
                            {sizingMode === 'Coverage' ? 'Desired loss offset' : 'Maximum protection budget'}
                          </span>
                          <strong className="calc-value" data-calc-value={sizingMode.toLowerCase()}>
                            {sizingMode === 'Coverage' ? `${Math.round(targetNumRaw)}%` : formatUsdMicro(budgetMicroRaw)}
                          </strong>
                        </div>

                        <div className="calc-slider-wrap">
                          <input
                            type="range"
                            className="calc-slider"
                            aria-label={sizingMode === 'Coverage' ? 'Desired loss offset (%)' : 'Maximum protection budget ($)'}
                            min={sizingMode === 'Coverage' ? 0 : budgetRange.min}
                            max={sizingMode === 'Coverage' ? 100 : budgetRange.max}
                            step={sizingMode === 'Coverage' ? 1 : 0.01}
                            value={activeSliderVal}
                            style={{ '--slider-pct': `${activeSliderPct}%` } as React.CSSProperties}
                            onChange={ev => (sizingMode === 'Coverage' ? setTarget : setBudget)(ev.target.value)}
                          />
                          <div className="calc-scale" aria-hidden="true">
                            {sizingMode === 'Coverage' ? (
                              <>
                                <span>0%</span>
                                <span>50%</span>
                                <span>100%</span>
                              </>
                            ) : (
                              <>
                                <span>$0</span>
                                <span>${budgetRange.mid.toLocaleString('en-US')}</span>
                                <span>${budgetRange.max.toLocaleString('en-US')}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="calc-grid" aria-label="Protection calculation summary">
                          <div className="calc-card" data-calc="target">
                            <span className="calc-card-label">Target net protection</span>
                            <strong className="calc-card-val">{formatUsdMicro(desiredNetMicro)}</strong>
                            {calcExplanation && calcExplanation.shortfallMicro > 0n && plan && plan.contracts > 0n && (
                              <span className="calc-card-sub">
                                Attainable: {formatUsdMicro(attainableNetMicro)} ({formatUsdMicro(calcExplanation.shortfallMicro)} shortfall)
                              </span>
                            )}
                          </div>

                          <div className="calc-card" data-calc="cost">
                            <span className="calc-card-label">Estimated cost</span>
                            <strong className="calc-card-val">{formatUsdMicro(outlayMicro)}</strong>
                            {plan && plan.contracts > 0n && (
                              <span className="calc-card-sub">Includes assumed {feePct}% fee</span>
                            )}
                          </div>

                          <div className="calc-card" data-calc="contracts">
                            <span className="calc-card-label">Approximate {selectedSide ?? 'YES'} contracts</span>
                            <strong className="calc-card-val">{formatContracts(contractsMicro)}</strong>
                            {plan && plan.contracts > 0n && (
                              <span className="calc-card-sub">
                                {effectiveLossBasis === 'trigger'
                                  ? `${Number(plan.estimatedCoverageBps) / 100}% of ${money(triggerLoss)} trigger loss (conditional on survival)`
                                  : effectiveness?.deeperTrigger && !effectiveness.triggersAtSelectedScenario
                                    ? `${Number(effectiveness.triggerCoverageBps) / 100}% of loss at ${money(effectiveness.triggerPrice)} trigger (0% at ${money(ap)})`
                                    : `${Number(plan.estimatedCoverageBps) / 100}% at ${money(ap)} (conditional on settlement)`}
                              </span>
                            )}
                          </div>

                          <div className="calc-card" data-calc="loss">
                            <span className="calc-card-label">Modeled loss</span>
                            <strong className="calc-card-val">{sizingLoss ? formatUsdMicro(sizingLoss) : '-'}</strong>
                            <span className="calc-card-sub">
                              {activeAsset} {activeSide} at {money(sizingBasisPrice)}{effectiveLossBasis === 'trigger' ? ' · Theoretical trigger' : ''}
                            </span>
                          </div>
                        </div>

                        {calcExplanation && (
                          <div className={`calc-status tone-${calcExplanation.tone}`} role="status">
                            <span className="calc-status-dot" aria-hidden="true" />
                            <div className="calc-status-body">
                              <strong>{calcExplanation.title}</strong>
                              <p>{calcExplanation.detail}</p>
                              {calcExplanation.quoteNote && <p className="calc-quote-note">{calcExplanation.quoteNote}</p>}
                            </div>
                          </div>
                        )}

                        <div className="calc-secondary-row">
                          <label className="calc-secondary-field">
                            <span>{sizingMode === 'Coverage' ? 'Maximum budget cap (USD)' : 'Exact budget amount (USD)'}</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={budget}
                              onChange={ev => setBudget(ev.target.value)}
                            />
                          </label>
                          <span className="calc-secondary-hint">
                            {sizingMode === 'Coverage'
                              ? 'Optional spending limit. Unused budget is never spent.'
                              : 'Maximum permitted spend. Stops once 100% target protection is reached.'}
                          </span>
                        </div>
                      </div>

                      {win && lose && plan && plan.contracts > 0n && effectiveness && (
                        effectiveness.deeperTrigger && !effectiveness.triggersAtSelectedScenario ? (
                          <div className="dual-compare" aria-label="Selected scenario versus contract trigger comparison">
                            <div className="dual-col">
                              <small className="eyebrow">AT YOUR SELECTED SCENARIO ({money(effectiveness.scenarioPrice)})</small>
                              <div className="dual-row">
                                <span>Perpetual modeled loss</span>
                                <strong>−{money(effectiveness.scenarioPerpLoss)}</strong>
                              </div>
                              <div className="dual-row">
                                <span>Prediction trigger status</span>
                                <strong>Does not trigger (requires {money(effectiveness.triggerPrice)})</strong>
                              </div>
                              <div className="dual-row">
                                <span>Combined outcome if price stops here</span>
                                <strong>{money(effectiveness.scenarioCombinedNoTrigger)}</strong>
                              </div>
                              <p className="subtle">
                                Without a prior touch of {money(effectiveness.triggerPrice)}, this contract pays $0.00 at {money(effectiveness.scenarioPrice)} (0% realized offset, plus {money(effectiveness.outlay)} cost).
                              </p>
                            </div>

                            <div className="dual-col dual-col-trigger">
                              <small className="eyebrow">
                                AT CONTRACT TRIGGER ({money(effectiveness.triggerPrice)}
                                {effectiveness.liquidation.status === 'precedes_trigger' || effectiveness.liquidation.status === 'simulated_precedes_trigger'
                                  ? ' · CONDITIONAL ON SURVIVAL'
                                  : ''})
                              </small>
                              <div className="dual-row">
                                <span>Recalculated perpetual loss</span>
                                <strong>−{money(effectiveness.triggerPerpLoss)}</strong>
                              </div>
                              <div className="dual-row">
                                <span>Additional loss beyond your scenario</span>
                                <strong>−{money(effectiveness.additionalLossToTrigger)}</strong>
                              </div>
                              <div className="dual-row">
                                <span>Conditional net payout (if YES settles)</span>
                                <strong>+{money(effectiveness.netPayout)} ({Number(effectiveness.triggerCoverageBps) / 100}% of trigger loss)</strong>
                              </div>
                              <div className="dual-row">
                                <span>Combined outcome at trigger if YES pays</span>
                                <strong>{money(effectiveness.triggerOutcomeIfPays)}</strong>
                              </div>
                              <p className="subtle">
                                {effectiveLossBasis === 'trigger'
                                  ? `Sizing against the ${money(effectiveness.triggerPerpLoss)} theoretical trigger loss yields ${Number(effectiveness.triggerCoverageBps) / 100}% conditional coverage (${money(effectiveness.triggerOutcomeIfPays)} remaining exposure if the position survives to ${money(effectiveness.triggerPrice)}).`
                                  : `A ${Number(plan.estimatedCoverageBps) / 100}% offset of your ${money(effectiveness.scenarioPrice)} loss covers only ${Number(effectiveness.triggerCoverageBps) / 100}% of your ${money(effectiveness.triggerPerpLoss)} loss at ${money(effectiveness.triggerPrice)}.`}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="outcomes">
                            <div className="outcome-card">
                              <small>Loss without protection</small>
                              <b>{money(win.perp)}</b>
                              <span>Unprotected {activeAsset} {activeSide} at {money(ap)}</span>
                            </div>
                            <div className="outcome-card outcome-win">
                              <small>Loss if prediction pays</small>
                              <b>{money(win.combined)}</b>
                              <span>+{money(plan.contracts)} gross payout ({money(win.hedge)} net after {money(win.outlay)} cost, conditional on settlement)</span>
                            </div>
                            <div className="outcome-card outcome-lose">
                              <small>Loss if prediction does not pay</small>
                              <b>{money(lose.combined)}</b>
                              <span>Perp loss plus {money(win.outlay)} hedge cost</span>
                            </div>
                          </div>
                        )
                      )}

                      {effectiveness && (
                        <div className={`liq-risk-box liq-${effectiveness.liquidation.status}`}>
                          <strong>{effectiveness.liquidation.label}</strong>
                          <p>{effectiveness.liquidation.detail}</p>
                          <p className="subtle">{effectiveness.settlementLimitation}</p>
                        </div>
                      )}

                      {plan?.warning && <p className="warning">{plan.warning}</p>}
                      {plan?.highPremium && <p className="warning">High premium: contract ask exceeds $0.50 per contract.</p>}

                      <div className="stage-footer between plan-cta-bar">
                        <button type="button" className="secondary" onClick={() => go('options')}>
                          ← Compare other markets
                        </button>
                        <button
                          type="button"
                          className="primary primary-lg"
                          disabled={!plan || !plan.contracts || plan.contracts <= 0n}
                          onClick={() => go('summary')}
                        >
                          Review my protection plan →
                        </button>
                      </div>

                      <details className="subtle-details">
                        <summary>Assumed fee, order-book depth &amp; horizon settings</summary>
                        {capacity && (
                          <p className="subtle">
                            {isFixture ? 'Simulated depth' : 'Visible indicative depth'}: {formatContracts(capacity.contracts)} contracts · Max spend {money(capCost)} · Max attainable offset {Number(capBps) / 100}% · Venue minimum $5.00.
                          </p>
                        )}
                        <div className="controls">
                          <label>
                            Assumed fee (%)
                            <input type="number" min="0" step="0.1" value={feePct} onChange={ev => setFeePct(ev.target.value)} />
                          </label>
                          <label>
                            Protection horizon (days)
                            <input type="number" min="1" step="1" value={days} onChange={ev => setDays(ev.target.value)} />
                          </label>
                        </div>
                      </details>

                      {win && lose && plan && plan.contracts > 0n && (
                        <details className="subtle-details">
                          <summary>Scenario chart &amp; custom closing price stress test</summary>
                          <div className="controls">
                            <label>
                              Test another closing price (USD)
                              <input type="number" min="0" step="any" value={exitPrice} onChange={ev => setClosingInput(ev.target.value)} />
                            </label>
                            {selectedRule?.kind === 'touch' && (
                              <label>
                                Binance window {selectedRule.down ? 'low' : 'high'} (USD)
                                <input type="number" min="0" step="any" value={extremeInput} onChange={ev => setExtremeInput(ev.target.value)} />
                              </label>
                            )}
                          </div>
                          {customRow ? (
                            <>
                              <p className="subtle">
                                At {money(exit)}, the prediction <strong>{customRow.won ? 'pays out' : 'does not pay'}</strong>. Combined P&amp;L from reference: <strong>{money(customRow.combined)}</strong>.
                              </p>
                              <Chart rows={[
                                { name: 'Adverse · pays', perp: String(win.perp), combined: String(win.combined) },
                                { name: 'Adverse · no payout', perp: String(lose.perp), combined: String(lose.combined) },
                                { name: 'Selected close', perp: String(customRow.perp), combined: String(customRow.combined) },
                              ]} />
                            </>
                          ) : (
                            <p className="subtle">Enter a valid closing price{selectedRule?.kind === 'touch' ? ' and compatible window extreme' : ''} to plot the scenario.</p>
                          )}
                        </details>
                      )}
                    </section>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {/* =================================================================
            COMPLETED SIMULATION SUMMARY + FUTURE LIVE EXECUTION PREVIEW
            ================================================================= */}
        {view === 'summary' && (
          <div className="stage-stack">
            <div className="stage-head">
              <div>
                <small className="eyebrow">SIMULATION COMPLETE</small>
                <h1>Your protection plan summary</h1>
                <p className="lead-sub">
                  Review your complete hypothetical protection plan below. No funds have been spent and no transaction has been signed.
                </p>
              </div>
              <button type="button" className="secondary small-btn" onClick={() => go('plan')}>
                ← Edit plan
              </button>
            </div>

            {!selectedMarket || !win || !lose || !plan ? (
              <section className="card">
                <h2>No completed plan ready yet</h2>
                <p className="subtle">Select a protection contract and sizing inputs first to review your plan summary.</p>
                <button type="button" className="primary" onClick={() => go('options')}>
                  Browse protection options →
                </button>
              </section>
            ) : (
              <>
                <section className="card summary-receipt">
                  <div className="status-row">
                    <span className="status-chip warn">Simulation summary · No transaction signed</span>
                    <span className={isObserved ? 'status-chip live' : 'status-chip sim'}>
                      {isObserved ? 'Observed wallet position' : 'Simulated position'}
                    </span>
                    <span className={isFixture ? 'status-chip sim' : effectiveness?.badgeTone === 'live' ? 'status-chip live' : 'status-chip warn'}>
                      {isFixture
                        ? 'Simulated practice contract: not a live hedge'
                        : effectiveness?.badgeLabel ?? (liveVerifiedSuitable ? 'Scenario-compatible hedge · Live indicative book' : 'Unsuitable: not a verified hedge')}
                    </span>
                  </div>

                  <dl className="receipt-grid">
                    <div className="receipt-item">
                      <dt>Selected position &amp; scenario</dt>
                      <dd>
                        <strong>{activeQty} {activeAsset} {activeSide}</strong>
                        <span>{portfolioMetrics ? money(portfolioMetrics.notional) : '-'} exposure · If {activeAsset} {down ? 'falls' : 'rises'} to {money(ap)}: −{money(loss)} modeled loss</span>
                      </dd>
                    </div>
                    <div className="receipt-item">
                      <dt>Prediction contract</dt>
                      <dd>
                        <strong>{formatMarketHeadline(selectedMarket.title, selectedRule, activeAsset)}</strong>
                        <span>Buy {selectedSide} · {Number(plan.contracts) / 1e6} contracts · Ends {formatDate(Number(selectedMarket.closeTime))}</span>
                      </dd>
                    </div>
                    <div className="receipt-item">
                      <dt>Estimated protection cost</dt>
                      <dd>
                        <strong>{money(win.outlay)}</strong>
                        <span>Premium {money(plan.cost)} + assumed {feePct}% fee {money(plan.fees)} · {money(budgetMicro! - win.outlay)} unused from {money(budgetMicro)} budget</span>
                      </dd>
                    </div>
                    <div className="receipt-item">
                      <dt>Requested vs. attainable offset</dt>
                      <dd>
                        <strong>
                          {effectiveLossBasis === 'trigger'
                            ? `${Number(plan.estimatedCoverageBps) / 100}% of ${money(triggerLoss)} trigger loss (${money(win.hedge)} net payout)`
                            : effectiveness?.deeperTrigger && !effectiveness.triggersAtSelectedScenario
                              ? `${Number(effectiveness.triggerCoverageBps) / 100}% at ${money(effectiveness.triggerPrice)} trigger (${money(win.hedge)} net payout)`
                              : `${Number(plan.estimatedCoverageBps) / 100}% (${money(win.hedge)} net offset)`}
                        </strong>
                        <span>
                          Basis: {effectiveLossBasis === 'trigger' ? `Contract trigger (${money(selectedRule?.threshold ?? null)})` : `Selected scenario (${money(ap)})`} · Requested {sizingMode === 'Coverage' ? `${Math.round(targetNumRaw)}% of ${money(sizingLoss)}` : `up to ${money(budgetMicro)} budget`}{calcExplanation ? ` · ${calcExplanation.title}` : ''}
                        </span>
                      </dd>
                    </div>
                  </dl>

                  {effectiveness?.deeperTrigger && !effectiveness.triggersAtSelectedScenario ? (
                    <div className="dual-compare">
                      <div className="dual-col">
                        <small className="eyebrow">AT YOUR SELECTED SCENARIO ({money(effectiveness.scenarioPrice)})</small>
                        <div className="dual-row">
                          <span>Perpetual modeled loss</span>
                          <strong>−{money(effectiveness.scenarioPerpLoss)}</strong>
                        </div>
                        <div className="dual-row">
                          <span>Prediction contribution (no trigger)</span>
                          <strong>−{money(effectiveness.outlay)} (0% offset)</strong>
                        </div>
                        <div className="dual-row">
                          <span>Combined outcome</span>
                          <strong>{money(effectiveness.scenarioCombinedNoTrigger)}</strong>
                        </div>
                      </div>
                      <div className="dual-col dual-col-trigger">
                        <small className="eyebrow">AT CONTRACT TRIGGER ({money(effectiveness.triggerPrice)})</small>
                        <div className="dual-row">
                          <span>Recalculated perpetual loss</span>
                          <strong>−{money(effectiveness.triggerPerpLoss)}</strong>
                        </div>
                        <div className="dual-row">
                          <span>Conditional net payout</span>
                          <strong>+{money(effectiveness.netPayout)} ({Number(effectiveness.triggerCoverageBps) / 100}%)</strong>
                        </div>
                        <div className="dual-row">
                          <span>Combined outcome at trigger</span>
                          <strong>{money(effectiveness.triggerOutcomeIfPays)}</strong>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="outcomes">
                      <div className="outcome-card">
                        <small>Loss without protection</small>
                        <b>{money(win.perp)}</b>
                        <span>Unprotected {activeAsset} {activeSide} at {money(ap)}</span>
                      </div>
                      <div className="outcome-card outcome-win">
                        <small>Outcome if prediction pays</small>
                        <b>{money(win.combined)}</b>
                        <span>+{money(plan.contracts)} gross payout ({money(win.hedge)} net after {money(win.outlay)} cost)</span>
                      </div>
                      <div className="outcome-card outcome-lose">
                        <small>Outcome if prediction does not pay</small>
                        <b>{money(lose.combined)}</b>
                        <span>Perp loss plus {money(win.outlay)} hedge cost</span>
                      </div>
                    </div>
                  )}

                  {effectiveness && (
                    <div className={`liq-risk-box liq-${effectiveness.liquidation.status}`}>
                      <strong>{effectiveness.liquidation.label}</strong>
                      <p>{effectiveness.liquidation.detail}</p>
                      <p className="subtle">{effectiveness.settlementLimitation}</p>
                    </div>
                  )}

                  {plan.warning && <p className="warning">{plan.warning}</p>}
                  {plan.highPremium && <p className="warning">High premium: contract ask exceeds $0.50 per contract.</p>}

                  <div className="limits-box">
                    <strong>Important limitations</strong>
                    <ul>
                      <li>All results are hypothetical scenario estimates based on {isFixture ? 'simulated assumptions' : 'indicative order-book depth'}, not guaranteed outcomes or confirmed fills.</li>
                      <li>Prediction payouts arrive only after market settlement and <strong>cannot prevent Phoenix perpetual liquidation</strong> or fund immediate margin calls.</li>
                      <li>Event occurrence does not guarantee an adverse price movement, and prediction-market contracts are not insurance.</li>
                    </ul>
                  </div>

                  <details className="subtle-details">
                    <summary>Scenario payoff chart</summary>
                    <Chart rows={[
                      { name: 'Adverse · pays', perp: String(win.perp), combined: String(win.combined) },
                      { name: 'Adverse · no payout', perp: String(lose.perp), combined: String(lose.combined) },
                    ]} />
                  </details>

                  <details className="subtle-details" id="strategy-review">
                    <summary>Advanced: Unsigned execution review (live submission disabled)</summary>
                    <p className="subtle">
                      Inspect unsigned transaction structure without submitting or spending funds.
                    </p>
                    <div className="controls">
                      <label>
                        Workflow mode
                        <select value={workflow} onChange={ev => setWorkflow(ev.target.value)}>
                          <option>Protect Existing Position</option>
                          <option>Open Protected Position</option>
                        </select>
                      </label>
                    </div>
                    <p className="subtle">
                      {workflow === 'Open Protected Position'
                        ? 'First inspect the hedge purchase. A keeper must fill the order before resizing the separate Phoenix leg.'
                        : 'Verify wallet ownership, current exposure, and a fresh executable quote.'}
                    </p>
                    {!isFixture && owner && !isObserved && workflow === 'Open Protected Position' && evidence?.result.suitable && (
                      <Prepare
                        key={[owner, activeQty, activeSide, selectedMarket.marketId, budget, target, days, feePct, refresh].join('|')}
                        label="Inspect unsigned first leg"
                        payload={{ owner, mode: 'Simulate', action: 'open-hedge', id: evidence.market.marketId, qty: activeQty, side: activeSide, budget, target: sizingMode === 'Budget' ? '100' : target, days, fee: feePct }}
                      />
                    )}
                    {!isFixture && owner && isObserved && workflow === 'Protect Existing Position' && actual && evidence?.result.suitable && (
                      <Prepare
                        key={[owner, positionKey, actual.source.basePositionLots, selectedMarket.marketId, budget, target, days, feePct, refresh].join('|')}
                        label="Prepare unsigned hedge"
                        payload={{ owner, mode: 'My wallet', action: 'buy', subaccount: selectedObserved!.subaccount, expectedLots: actual.source.basePositionLots, id: evidence.market.marketId, budget, target: sizingMode === 'Budget' ? '100' : target, days, fee: feePct }}
                      />
                    )}
                    <button type="button" className="secondary" disabled>
                      Preview only · Submission disabled
                    </button>
                  </details>
                </section>

                {/* Future Live Execution Workflow Preview (Clearly Distinguished, Never Simulated as Confirmed) */}
                <section className="card future-preview">
                  <div className="status-row">
                    <span className="status-chip warn">Future workflow preview · Not enabled</span>
                  </div>
                  <h2>What happens when live execution is enabled?</h2>
                  <p className="future-disclaimer">
                    Live execution is not enabled in this demonstration. No funds have been spent, no prediction contracts have been purchased, and no transactions have been signed.
                  </p>
                  <ol className="future-steps">
                    <li>
                      <span className="future-step-num">1</span>
                      <div>
                        <strong>Refresh and validate the executable market quote</strong>
                        <p>Re-check live Phoenix exposure, historical eligibility, and current Jupiter order-book depth before building an order.</p>
                      </div>
                    </li>
                    <li>
                      <span className="future-step-num">2</span>
                      <div>
                        <strong>Review and approve the transaction through Phantom or Solflare</strong>
                        <p>Inspect the exact unsigned Solana transaction details and authorize it non-custodially inside your own wallet.</p>
                      </div>
                    </li>
                    <li>
                      <span className="future-step-num">3</span>
                      <div>
                        <strong>Submit and verify the transaction and resulting position</strong>
                        <p>Broadcast the signed order on Solana and reconcile the confirmed prediction-market position on-chain.</p>
                      </div>
                    </li>
                    <li>
                      <span className="future-step-num">4</span>
                      <div>
                        <strong>Monitor protection alongside your perpetual trade</strong>
                        <p>Track active hedge coverage alongside your perpetual position, with workflows to close early or claim after settlement.</p>
                      </div>
                    </li>
                  </ol>
                </section>

                <div className="stage-footer between">
                  <button type="button" className="secondary" onClick={() => go('plan')}>
                    ← Edit protection plan
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      setMarketId('')
                      setClosingInput('')
                      setExtremeInput('')
                      go('position')
                    }}
                  >
                    Start another simulation
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* =================================================================
            SECONDARY UTILITY VIEW — WALLET, POSITIONS & ACTIVITY
            ================================================================= */}
        {view === 'wallet' && (
          <div className="stage-stack">
            <div className="stage-head">
              <div>
                <small className="eyebrow">SECONDARY WORKSPACE</small>
                <h1>Wallet, positions &amp; activity</h1>
              </div>
              <div className="btn-row">
                <button type="button" className="secondary small-btn" onClick={() => setRefresh(x => x + 1)}>
                  ↻ Refresh
                </button>
                <button type="button" className="primary small-btn" onClick={() => go(lastJourneyView)}>
                  ← Back to journey
                </button>
              </div>
            </div>

            {pendingSignActive && (
              <div className="warning" role="status">
                <p><strong>Awaiting wallet signature.</strong> Complete signing in your wallet app, or clear this pending request if you cancelled.</p>
                <button type="button" className="secondary" onClick={cancelPendingSign}>Clear pending request</button>
              </div>
            )}

            {owner ? (
              <WalletHoldings
                owner={owner}
                balances={balances.data}
                balancesError={balances.error}
                predictionCount={positions.data?.data.length}
                predictionError={positions.error}
              />
            ) : (
              <section className="card">
                <h2>No wallet connected</h2>
                <p className="subtle">
                  Connect Phantom or Solflare to read your on-chain token balances, Phoenix perpetual positions, and Jupiter prediction positions. Connecting is read-only; live execution remains disabled.
                </p>
                <div className="btn-row">
                  <button type="button" className="primary" onClick={openPicker}>Connect wallet</button>
                  <button type="button" className="secondary" onClick={startSampleFlow}>Try a sample position</button>
                </div>
              </section>
            )}

            {owner && allPositions.length > 0 && (
              <section className="card">
                <h2>Phoenix perpetual positions</h2>
                <div className="position-cards">
                  {allPositions.map(({ key, subaccount, p }) => (
                    <button
                      key={key}
                      type="button"
                      className="pos-select-card"
                      onClick={() => {
                        setSourceMode('wallet')
                        setPositionKey(key)
                        go('position')
                      }}
                    >
                      <strong>Subaccount {subaccount} · {p.source.symbol} · {p.normalized?.units ?? p.source.basePositionLots + ' lots'}</strong>
                      <span>Notional {usd(p.normalized?.notional)} · Unrealized PnL {usd(p.normalized?.unrealized)} · Protect →</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="card">
              <h2>Jupiter prediction positions</h2>
              <p className="subtle">
                {owner
                  ? positions.error ?? (positions.data ? positions.data.data.length + ' prediction positions' : 'Refreshing venue positions…')
                  : 'Connect a wallet to read current Jupiter prediction positions.'}
              </p>
              {positions.data?.data.map((v, i) => (
                <details key={i} className="subtle-details">
                  <summary>{String(v.marketId ?? 'Event position')}</summary>
                  <p className="subtle">
                    Position {String((v.pubkey ?? v.positionPubkey) ?? 'unavailable')} · Value {usd(v.valueUsd as string)} · Claimable {String(v.claimable ?? 'unknown')}
                  </p>
                  <Prepare key={owner + String((v.pubkey ?? v.positionPubkey))} label="Inspect unsigned sale" payload={{ owner, position: (v.pubkey ?? v.positionPubkey), action: 'sell' }} />
                  {v.claimable === true && <Prepare label="Inspect unsigned claim" payload={{ owner, position: (v.pubkey ?? v.positionPubkey), action: 'claim' }} />}
                </details>
              ))}
              <p className="subtle">
                Order confirmation and actual acquired exposure are tracked separately. No confirmed EventShield fills in this session.
              </p>
            </section>

            {owner && (
              <>
                <WalletReceipts owner={owner} />
                <section className="card">
                  <h2>Phoenix account diagnostics (unsigned)</h2>
                  <CollateralReview key={owner} owner={owner} />
                </section>
              </>
            )}

            <section className="card">
              <h2>Multi-leg recovery rehearsal</h2>
              <p className="subtle">Synthetic state-machine rehearsal showing how partial fills and declined second legs are handled safely.</p>
              <Recovery />
            </section>
          </div>
        )}

        <footer className="site-footer">
          <div className="footer-left">
            <span>EventShield</span>
            <span className="footer-sep" aria-hidden="true">·</span>
            <Link href="/about" className="footer-link">About EventShield &amp; the Build</Link>
          </div>
          <span>Non-custodial Solana risk workspace · Read-only · Live execution disabled</span>
        </footer>
      </main>
    </>
  )
}
