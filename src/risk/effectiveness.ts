import { value, scenario, type Exposure, type Fill } from './engine'
import { outcome, type Horizon, type Rule, type Side } from './resolution'

export type MarginMode = 'cross' | 'isolated' | 'simulated' | 'unknown'

export interface LiquidationContext {
  mode: MarginMode
  /** Authoritative protocol liquidation price in micro-USD if available; null when unknown. */
  liquidationPrice: bigint | null
  /** Explicit modeled assumptions for simulated positions only (never invented for live Phoenix accounts). */
  simulatedEquityMicro?: bigint | null
  simulatedMaintenanceBps?: bigint | null
  /** Cross-margin subaccount context when observed from Phoenix. */
  otherPositionsCount?: number
  hasRestingOrders?: boolean
  hasSpotCollateral?: boolean
  riskState?: string | null
  riskTier?: string | null
}

export type LiquidationStatus =
  | 'precedes_trigger'
  | 'simulated_precedes_trigger'
  | 'cross_margin_uncertain'
  | 'unknown'
  | 'boundary_beyond_trigger'
  | 'simulated_survives_assumed'

export interface LiquidationAssessment {
  status: LiquidationStatus
  boundaryPrice: bigint | null
  isSimulatedAssumption: boolean
  preservesPosition: false
  label: string
  detail: string
}

export type HedgeClassification =
  | 'scenario_compatible'
  | 'extreme_move_delayed'
  | 'unsuitable_liquidation'
  | 'insufficient_info'
  | 'unsuitable_technical'

export interface HedgeEffectivenessInput {
  position: Exposure
  rule: Rule
  side: Side
  adversePrice: bigint
  plan: (Fill & { desiredNetPayout: bigint; estimatedCoverageBps: bigint; suitable: boolean; excessive: boolean }) | null
  priorTouch: Horizon['priorTouch']
  baseEligible: boolean
  isFixture?: boolean
  liquidation: LiquidationContext
}

export interface HedgeEffectiveness {
  classification: HedgeClassification
  badgeLabel: string
  badgeTone: 'live' | 'sim' | 'warn'
  isVerifiedScenarioHedge: boolean
  summary: string
  // Dual-price invariants
  referencePrice: bigint
  entryPrice: bigint | null
  scenarioPrice: bigint
  triggerPrice: bigint
  deeperTrigger: boolean
  triggersAtSelectedScenario: boolean
  // Linear perpetual P&L at both prices (strictly quantity * price move, never double-multiplied by leverage)
  scenarioPerpLoss: bigint
  triggerPerpLoss: bigint
  additionalLossToTrigger: bigint
  scenarioUnrealizedFromEntry: bigint | null
  triggerUnrealizedFromEntry: bigint | null
  // Prediction payout & net outcomes
  outlay: bigint
  grossPayout: bigint
  netPayout: bigint
  // At selected adverse scenario (never blends a deeper trigger's payout onto an untriggered price!)
  scenarioCombinedNoTrigger: bigint
  scenarioCombinedIfPays: bigint
  scenarioRealizedCoverageBps: bigint
  // At contract trigger price (recalculated perpetual loss at trigger!)
  triggerOutcomeWithoutHedge: bigint
  triggerOutcomeIfPays: bigint
  triggerOutcomeIfNoPay: bigint
  triggerCoverageBps: bigint
  // Liquidation & settlement separation
  liquidation: LiquidationAssessment
  settlementLimitation: string
}

const DEFAULT_SIM_MAINTENANCE_BPS = 250n // 2.5% assumed maintenance margin for simulated positions only

function fmtUsd(micro: bigint): string {
  const neg = micro < 0n
  const num = Number(neg ? -micro : micro) / 1e6
  return (neg ? '-$' : '$') + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function assessLiquidationRisk(
  position: Exposure,
  triggerPrice: bigint,
  ctx: LiquidationContext,
): LiquidationAssessment {
  const down = position.lots > 0n
  const absLots = down ? position.lots : -position.lots

  // 1. Authoritative protocol liquidation price supplied
  if (ctx.liquidationPrice !== null && ctx.liquidationPrice > 0n) {
    const precedes = down ? ctx.liquidationPrice >= triggerPrice : ctx.liquidationPrice <= triggerPrice
    if (precedes) {
      return {
        status: 'precedes_trigger',
        boundaryPrice: ctx.liquidationPrice,
        isSimulatedAssumption: false,
        preservesPosition: false,
        label: 'Liquidation may precede trigger',
        detail: `Projected liquidation boundary (${fmtUsd(ctx.liquidationPrice)}) is reached before the prediction trigger (${fmtUsd(triggerPrice)}). The perpetual position may be liquidated before the contract condition is met, and Phoenix mark price can also diverge from Binance BTC/USDT.`,
      }
    }

    if (ctx.mode === 'cross' && ((ctx.otherPositionsCount ?? 0) > 0 || ctx.hasRestingOrders || ctx.hasSpotCollateral)) {
      return {
        status: 'cross_margin_uncertain',
        boundaryPrice: ctx.liquidationPrice,
        isSimulatedAssumption: false,
        preservesPosition: false,
        label: 'Cross-margin liquidation risk uncertain',
        detail: `Single-asset liquidation estimate (${fmtUsd(ctx.liquidationPrice)}) is beyond ${fmtUsd(triggerPrice)}, but this cross-margin subaccount holds additional exposure (${ctx.otherPositionsCount ?? 0} other positions${ctx.hasRestingOrders ? ', open orders' : ''}${ctx.hasSpotCollateral ? ', spot collateral' : ''}) that can shift account liquidation earlier.`,
      }
    }

    return {
      status: 'boundary_beyond_trigger',
      boundaryPrice: ctx.liquidationPrice,
      isSimulatedAssumption: false,
      preservesPosition: false,
      label: 'Liquidation boundary beyond trigger (mark-price risk remains)',
      detail: `Current liquidation boundary (${fmtUsd(ctx.liquidationPrice)}) sits beyond ${fmtUsd(triggerPrice)}, but Phoenix mark price and Binance BTC/USDT can diverge, and prediction payouts do not add Phoenix margin automatically.`,
    }
  }

  // 2. Simulated position with explicit modeled collateral & maintenance-margin assumption
  if (ctx.mode === 'simulated' && ctx.simulatedEquityMicro && ctx.simulatedEquityMicro > 0n) {
    const mmBps = ctx.simulatedMaintenanceBps ?? DEFAULT_SIM_MAINTENANCE_BPS
    const triggerLossSigned = value(position, triggerPrice - position.reference)
    const triggerLoss = triggerLossSigned < 0n ? -triggerLossSigned : 0n
    const triggerNotional = value({ ...position, lots: absLots }, triggerPrice)
    const maintAtTrigger = (triggerNotional * mmBps + 9999n) / 10000n
    const remainingEquity = ctx.simulatedEquityMicro - triggerLoss

    // Exact linear boundary under stated static assumption:
    // Long:  equity - qty*(ref - P) = qty*P*mm  =>  P*(1 - mm) = ref - equity/qty  =>  P = (notional - equity) / (qty*(1 - mm))
    // Short: equity - qty*(P - ref) = qty*P*mm  =>  P*(1 + mm) = ref + equity/qty  =>  P = (notional + equity) / (qty*(1 + mm))
    const refNotional = value({ ...position, lots: absLots }, position.reference)
    let assumedBoundary: bigint | null = null
    if (absLots > 0n) {
      const scale = position.exponent >= 0 ? 10n ** BigInt(position.exponent) : 1n
      const denomFactor = down ? 10000n - mmBps : 10000n + mmBps
      const numer = down ? refNotional - ctx.simulatedEquityMicro : refNotional + ctx.simulatedEquityMicro
      if (numer > 0n && denomFactor > 0n) {
        assumedBoundary = position.exponent >= 0
          ? (numer * 10000n * scale) / (absLots * denomFactor)
          : (numer * 10000n) / (absLots * (10n ** BigInt(-position.exponent)) * denomFactor)
      }
    }

    const mmPctLabel = `${Number(mmBps) / 100}%`
    if (remainingEquity <= maintAtTrigger) {
      return {
        status: 'simulated_precedes_trigger',
        boundaryPrice: assumedBoundary,
        isSimulatedAssumption: true,
        preservesPosition: false,
        label: 'Simulated margin depleted before trigger',
        detail: `Under your simulated initial margin (${fmtUsd(ctx.simulatedEquityMicro)}) and an assumed ${mmPctLabel} maintenance margin, modeled equity falls below maintenance${assumedBoundary ? ` near ${fmtUsd(assumedBoundary)}` : ''} before ${position.asset} reaches the ${fmtUsd(triggerPrice)} contract trigger. A leveraged position could be liquidated before the prediction pays.`,
      }
    }

    return {
      status: 'simulated_survives_assumed',
      boundaryPrice: assumedBoundary,
      isSimulatedAssumption: true,
      preservesPosition: false,
      label: 'Simulated margin assumption only (not Phoenix liquidation)',
      detail: `Assumes ${fmtUsd(ctx.simulatedEquityMicro)} simulated initial margin and ${mmPctLabel} maintenance margin${assumedBoundary ? ` (modeled boundary ~${fmtUsd(assumedBoundary)})` : ''}. Actual Phoenix liquidation depends on cross-margin account health, mark price, funding, and fees, and prediction proceeds arrive only after settlement.`,
    }
  }

  // 3. Unknown liquidation or margin state (fail closed, never assume survival!)
  const crossExtra =
    ctx.mode === 'cross'
      ? ` Cross-margin account health${ctx.otherPositionsCount ? ` across ${ctx.otherPositionsCount + 1} positions` : ''} cannot be projected from stateless snapshots alone.`
      : ''
  return {
    status: 'unknown',
    boundaryPrice: null,
    isSimulatedAssumption: false,
    preservesPosition: false,
    label: 'Liquidation risk unknown',
    detail: `Phoenix liquidation boundary cannot be established reliably from current account inputs.${crossExtra} Do not assume this perpetual position survives to ${fmtUsd(triggerPrice)} or that a prediction payout can prevent liquidation.`,
  }
}

export function evaluateHedgeEffectiveness(input: HedgeEffectivenessInput): HedgeEffectiveness {
  const { position, rule, side, adversePrice, plan, priorTouch, baseEligible, isFixture = false, liquidation } = input
  const down = position.lots > 0n
  const triggerPrice = rule.threshold

  // Linear perpetual loss from reference at both prices (quantity * price delta; NEVER multiplied by leverage)
  const scenarioDelta = value(position, adversePrice - position.reference)
  const triggerDelta = value(position, triggerPrice - position.reference)
  const scenarioPerpLoss = scenarioDelta < 0n ? -scenarioDelta : 0n
  const triggerPerpLoss = triggerDelta < 0n ? -triggerDelta : 0n
  const additionalLossToTrigger = triggerPerpLoss > scenarioPerpLoss ? triggerPerpLoss - scenarioPerpLoss : 0n

  const scenarioUnrealizedFromEntry = position.entry !== null ? value(position, adversePrice - position.entry) : null
  const triggerUnrealizedFromEntry = position.entry !== null ? value(position, triggerPrice - position.entry) : null

  const deeperTrigger = down ? triggerPrice < adversePrice : triggerPrice > adversePrice
  const scenarioOutcome = outcome(rule, side, { price: adversePrice, complete: true, priorTouch })
  const triggersAtSelectedScenario = scenarioOutcome === true

  const outlay = plan ? plan.cost + plan.fees : 0n
  const grossPayout = plan ? plan.contracts : 0n
  const netPayout = grossPayout > outlay ? grossPayout - outlay : 0n

  // Exact scenario rows via engine.scenario (no manual ad-hoc math)
  const fill: Fill = plan ?? { contracts: 0n, cost: 0n, fees: 0n }
  const atScenarioNoTrigger = scenario(position, adversePrice, fill, false, 'Selected scenario without payout')
  const atScenarioIfPays = scenario(position, adversePrice, fill, true, 'Selected scenario with conditional payout')
  const atTriggerIfPays = scenario(position, triggerPrice, fill, true, 'Contract trigger with conditional payout')
  const atTriggerNoPay = scenario(position, triggerPrice, fill, false, 'Contract trigger without payout')

  const scenarioRealizedCoverageBps =
    triggersAtSelectedScenario && scenarioPerpLoss > 0n
      ? (netPayout * 10000n) / scenarioPerpLoss
      : 0n
  const triggerCoverageBps =
    triggerPerpLoss > 0n
      ? (netPayout * 10000n) / triggerPerpLoss
      : 0n

  const liq = assessLiquidationRisk(position, triggerPrice, liquidation)

  const settlementLimitation =
    'Reaching the Binance BTC/USDT trigger makes the contract eligible for YES resolution, not immediate Phoenix margin. Resolution, settlement, claimability, and any manual transfer into Phoenix happen separately, and early resale before settlement is unverified and depends on live bids and liquidity.'

  // Strict four-category classification (Section 6)
  let classification: HedgeClassification
  let badgeLabel: string
  let badgeTone: 'live' | 'sim' | 'warn'
  let summary: string

  if (!baseEligible || (plan !== null && !plan.suitable)) {
    classification = 'unsuitable_technical'
    badgeLabel = 'Unsuitable: not a verified hedge'
    badgeTone = 'warn'
    summary = 'Contract failed eligibility, history, freshness, liquidity, or minimum-order suitability checks.'
  } else if (liq.status === 'precedes_trigger' || liq.status === 'simulated_precedes_trigger') {
    classification = 'unsuitable_liquidation'
    badgeLabel = 'Unsuitable: liquidation may precede trigger'
    badgeTone = 'warn'
    summary = liq.detail
  } else if (!isFixture && (liq.status === 'unknown' || liq.status === 'cross_margin_uncertain')) {
    classification = 'insufficient_info'
    badgeLabel = 'Liquidation risk unknown: unverified position survival'
    badgeTone = 'warn'
    summary = deeperTrigger
      ? `Trigger (${fmtUsd(triggerPrice)}) is beyond your ${fmtUsd(adversePrice)} scenario (${fmtUsd(additionalLossToTrigger)} additional loss), and liquidation risk cannot be established reliably.`
      : liq.detail
  } else if (deeperTrigger && !triggersAtSelectedScenario) {
    classification = 'extreme_move_delayed'
    badgeLabel = down ? 'Extreme downside only: trigger deeper than scenario' : 'Extreme move only: trigger beyond scenario'
    badgeTone = 'warn'
    summary = `This contract requires ${position.asset} to reach ${fmtUsd(triggerPrice)}, which adds ${fmtUsd(additionalLossToTrigger)} in modeled perpetual loss beyond your ${fmtUsd(adversePrice)} scenario before the contract can pay.`
  } else {
    classification = 'scenario_compatible'
    badgeLabel = isFixture ? 'Simulated practice contract: not a live hedge' : 'Scenario-compatible hedge · Live indicative book'
    badgeTone = isFixture ? 'sim' : 'live'
    summary = 'Trigger is compatible with your modeled adverse scenario under observed rules and depth. Payout remains conditional on Binance BTC/USDT resolution and settlement timing, and does not prevent Phoenix liquidation.'
  }

  return {
    classification,
    badgeLabel,
    badgeTone,
    isVerifiedScenarioHedge: !isFixture && classification === 'scenario_compatible',
    summary,
    referencePrice: position.reference,
    entryPrice: position.entry,
    scenarioPrice: adversePrice,
    triggerPrice,
    deeperTrigger,
    triggersAtSelectedScenario,
    scenarioPerpLoss,
    triggerPerpLoss,
    additionalLossToTrigger,
    scenarioUnrealizedFromEntry,
    triggerUnrealizedFromEntry,
    outlay,
    grossPayout,
    netPayout,
    scenarioCombinedNoTrigger: atScenarioNoTrigger.combined!,
    scenarioCombinedIfPays: atScenarioIfPays.combined!,
    scenarioRealizedCoverageBps,
    triggerOutcomeWithoutHedge: atTriggerIfPays.perp,
    triggerOutcomeIfPays: atTriggerIfPays.combined!,
    triggerOutcomeIfNoPay: atTriggerNoPay.combined!,
    triggerCoverageBps,
    liquidation: liq,
    settlementLimitation,
  }
}
