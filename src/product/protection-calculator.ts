import type { HedgeClassification } from '../risk/effectiveness'

export type SizingMode = 'Budget' | 'Coverage'
export type LossBasis = 'scenario' | 'trigger'

export type ConstraintKind =
  | 'zero'
  | 'venue_min'
  | 'venue_min_overhedge'
  | 'liquidity'
  | 'budget'
  | 'target_reached'
  | 'conditional_target_reached'

export type ConstraintTone = 'neutral' | 'success' | 'info' | 'warn'

export interface ProtectionConstraintInput {
  mode: SizingMode
  lossBasis?: LossBasis
  classification?: HedgeClassification
  lossMicro: bigint
  desiredNetMicro: bigint
  targetPct: number
  budgetMicro: bigint
  outlayMicro: bigint
  contractsMicro: bigint
  attainableNetMicro: bigint
  excessive: boolean
  minOrderMicro: bigint
  depthContractsMicro: bigint | null
  depthNetMicro: bigint | null
  side: 'YES' | 'NO'
  quoteChanged: boolean
}

export interface ProtectionExplanation {
  kind: ConstraintKind
  tone: ConstraintTone
  title: string
  detail: string
  shortfallMicro: bigint
  unusedBudgetMicro: bigint
  quoteNote: string | null
}

export function formatUsdMicro(micro: bigint): string {
  const neg = micro < 0n
  const value = Number(neg ? -micro : micro) / 1e6
  return (neg ? '-$' : '$') + value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function formatContracts(micro: bigint): string {
  if (micro <= 0n) return '0'
  const value = Number(micro) / 1e6
  const isWhole = micro % 1_000_000n === 0n
  return value.toLocaleString('en-US', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

export function budgetSliderRange(
  fullTargetCostMicro: bigint | null,
  enteredBudgetMicro: bigint | null,
  depthCapCostMicro: bigint | null,
): { min: number; mid: number; max: number } {
  const fullUsd = fullTargetCostMicro && fullTargetCostMicro > 0n ? Number(fullTargetCostMicro) / 1e6 : 0
  const depthUsd = depthCapCostMicro && depthCapCostMicro > 0n ? Number(depthCapCostMicro) / 1e6 : 0
  const enteredUsd = enteredBudgetMicro && enteredBudgetMicro > 0n ? Number(enteredBudgetMicro) / 1e6 : 0
  const anchor = fullUsd > 0 ? fullUsd : depthUsd > 0 ? depthUsd : 100
  const rawMax = Math.max(Math.ceil(anchor * 1.5), Math.ceil(enteredUsd), 20)
  const step = rawMax <= 100 ? 10 : rawMax <= 500 ? 20 : 50
  const max = Math.ceil(rawMax / step) * step
  return { min: 0, mid: max / 2, max }
}

export function describeProtectionConstraint(input: ProtectionConstraintInput): ProtectionExplanation {
  const {
    mode,
    lossBasis = 'scenario',
    classification = 'scenario_compatible',
    desiredNetMicro,
    targetPct,
    budgetMicro,
    outlayMicro,
    contractsMicro,
    attainableNetMicro,
    excessive,
    minOrderMicro,
    depthContractsMicro,
    depthNetMicro,
    side,
    quoteChanged,
  } = input

  const unusedBudgetMicro = budgetMicro > outlayMicro ? budgetMicro - outlayMicro : 0n
  const shortfallMicro = desiredNetMicro > attainableNetMicro ? desiredNetMicro - attainableNetMicro : 0n
  const quoteNote = quoteChanged
    ? 'Market prices have changed. Protection estimates have been recalculated using the latest observed quote.'
    : null
  const minStr = formatUsdMicro(minOrderMicro)
  const survivalCaveat =
    classification === 'unsuitable_liquidation'
      ? ' Conditional on position survival; the perpetual position may be liquidated before this trigger is reached.'
      : classification === 'insufficient_info'
        ? ' Liquidation risk is unknown; do not assume position survival.'
        : classification === 'extreme_move_delayed' && lossBasis === 'scenario'
          ? ' This contract does not trigger at your selected scenario alone.'
          : classification === 'extreme_move_delayed' && lossBasis === 'trigger'
            ? ' Conditional on reaching the contract trigger, position survival, and market settlement.'
            : ''

  if (desiredNetMicro <= 0n || targetPct <= 0) {
    return {
      kind: 'zero',
      tone: 'neutral',
      title: 'No protection selected',
      detail: 'Move the slider above 0% to estimate protection cost and contract quantity.',
      shortfallMicro: 0n,
      unusedBudgetMicro: budgetMicro,
      quoteNote,
    }
  }

  if (budgetMicro <= 0n) {
    return {
      kind: 'zero',
      tone: 'neutral',
      title: 'No budget allocated',
      detail: 'Move the budget slider above $0.00 to estimate attainable protection.',
      shortfallMicro: desiredNetMicro,
      unusedBudgetMicro: 0n,
      quoteNote,
    }
  }

  if (contractsMicro <= 0n) {
    if (depthContractsMicro !== null && depthContractsMicro <= 0n) {
      return {
        kind: 'liquidity',
        tone: 'warn',
        title: 'Market liquidity limits protection',
        detail: 'Available order-book liquidity limits the number of contracts that can be purchased at the observed prices.',
        shortfallMicro: desiredNetMicro,
        unusedBudgetMicro: budgetMicro,
        quoteNote,
      }
    }
    return {
      kind: 'venue_min',
      tone: 'warn',
      title: 'Venue minimum applies',
      detail: `The venue's minimum purchase is ${minStr}. Your requested protection amount cannot be purchased below this threshold.`,
      shortfallMicro: desiredNetMicro,
      unusedBudgetMicro: budgetMicro,
      quoteNote,
    }
  }

  if (excessive) {
    return {
      kind: 'venue_min_overhedge',
      tone: 'warn',
      title: 'Venue minimum applies',
      detail: `The venue's minimum purchase is ${minStr}, which exceeds your requested protection for this modeled loss.`,
      shortfallMicro: 0n,
      unusedBudgetMicro,
      quoteNote,
    }
  }

  if (shortfallMicro > 0n) {
    const liquidityBound =
      depthContractsMicro !== null &&
      contractsMicro >= depthContractsMicro &&
      (depthNetMicro === null || depthNetMicro < desiredNetMicro)

    if (liquidityBound) {
      return {
        kind: 'liquidity',
        tone: classification === 'unsuitable_liquidation' ? 'warn' : 'info',
        title: 'Market liquidity limits protection',
        detail: `Available order-book liquidity limits the purchase to ${formatContracts(contractsMicro)} ${side} contracts (${formatUsdMicro(attainableNetMicro)} attainable net protection, ${formatUsdMicro(shortfallMicro)} below your ${formatUsdMicro(desiredNetMicro)} target).${survivalCaveat}`,
        shortfallMicro,
        unusedBudgetMicro,
        quoteNote,
      }
    }

    return {
      kind: 'budget',
      tone: classification === 'unsuitable_liquidation' ? 'warn' : 'info',
      title: 'Budget limits protection',
      detail: `Your ${formatUsdMicro(budgetMicro)} budget cannot fully cover your requested loss offset. The calculator shows the maximum attainable protection (${formatUsdMicro(attainableNetMicro)}, ${formatUsdMicro(shortfallMicro)} shortfall) within your budget.${survivalCaveat}`,
      shortfallMicro,
      unusedBudgetMicro,
      quoteNote,
    }
  }

  const pctLabel = Number.isInteger(targetPct) ? `${targetPct}%` : `${targetPct.toFixed(2)}%`
  const unusedSentence = unusedBudgetMicro > 0n
    ? ` The remaining ${formatUsdMicro(unusedBudgetMicro)} of your budget is not needed.${mode === 'Budget' ? ' Increasing the budget further will not change the estimated purchase.' : ''}`
    : ` This uses your full ${formatUsdMicro(budgetMicro)} budget.`

  // Never show an unqualified green "Protection target reached" when contract is unsuitable,
  // liquidation may precede trigger, liquidation risk is unknown, or contract doesn't trigger at scenario.
  if (classification === 'unsuitable_liquidation') {
    return {
      kind: 'conditional_target_reached',
      tone: 'warn',
      title: 'Conditional calculation only: position may liquidate before trigger',
      detail: `Numerically reaches your ${pctLabel} ${lossBasis === 'trigger' ? 'theoretical trigger ' : ''}offset (${formatUsdMicro(outlayMicro)} estimated cost).${unusedSentence} However, this contract is unsuitable for preserving the position because liquidation may occur before the trigger is met.`,
      shortfallMicro: 0n,
      unusedBudgetMicro,
      quoteNote,
    }
  }

  if (classification === 'insufficient_info') {
    return {
      kind: 'conditional_target_reached',
      tone: 'warn',
      title: 'Conditional calculation only: liquidation risk unknown',
      detail: `Numerically reaches your ${pctLabel} ${lossBasis === 'trigger' ? 'theoretical trigger ' : ''}offset (${formatUsdMicro(outlayMicro)} estimated cost).${unusedSentence} Phoenix liquidation risk cannot be established reliably; do not assume position survival.`,
      shortfallMicro: 0n,
      unusedBudgetMicro,
      quoteNote,
    }
  }

  if (classification === 'unsuitable_technical') {
    return {
      kind: 'conditional_target_reached',
      tone: 'warn',
      title: 'Hypothetical calculation only: contract unsuitable',
      detail: `Numerically calculated at ${formatUsdMicro(outlayMicro)}, but this contract failed suitability checks and is not a verified hedge.`,
      shortfallMicro: 0n,
      unusedBudgetMicro,
      quoteNote,
    }
  }

  if (classification === 'extreme_move_delayed') {
    if (lossBasis === 'trigger') {
      return {
        kind: 'conditional_target_reached',
        tone: 'info',
        title: 'Conditional trigger offset reached (extreme move only)',
        detail: `Your ${pctLabel} theoretical trigger offset requires approximately ${formatUsdMicro(outlayMicro)}.${unusedSentence} Outcomes are conditional on the trigger being hit, position survival, and market settlement.`,
        shortfallMicro: 0n,
        unusedBudgetMicro,
        quoteNote,
      }
    }
    return {
      kind: 'conditional_target_reached',
      tone: 'warn',
      title: 'Conditional calculation only: does not trigger at your scenario',
      detail: `Numerically sizes to ${pctLabel} of your selected scenario loss (${formatUsdMicro(outlayMicro)} estimated cost).${unusedSentence} Without a prior touch, this contract pays $0.00 unless price reaches the deeper trigger.`,
      shortfallMicro: 0n,
      unusedBudgetMicro,
      quoteNote,
    }
  }

  if (unusedBudgetMicro > 0n) {
    const extraHint =
      mode === 'Budget'
        ? ' Increasing the budget further will not change the estimated purchase.'
        : ''
    return {
      kind: 'target_reached',
      tone: 'success',
      title: 'Protection target reached',
      detail: `Your ${pctLabel} protection target requires approximately ${formatUsdMicro(outlayMicro)}. The remaining ${formatUsdMicro(unusedBudgetMicro)} of your budget is not needed.${extraHint}`,
      shortfallMicro: 0n,
      unusedBudgetMicro,
      quoteNote,
    }
  }

  return {
    kind: 'target_reached',
    tone: 'success',
    title: 'Protection target reached',
    detail: `Your ${pctLabel} protection target requires approximately ${formatUsdMicro(outlayMicro)}, using your full ${formatUsdMicro(budgetMicro)} budget.`,
    shortfallMicro: 0n,
    unusedBudgetMicro: 0n,
    quoteNote,
  }
}
