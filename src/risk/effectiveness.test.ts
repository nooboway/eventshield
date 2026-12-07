import { describe, expect, it } from 'vitest'
import { decimal, size, type Exposure, type Market } from './engine'
import { parseRule, protectiveSide, outcome } from './resolution'
import { assessLiquidationRisk, evaluateHedgeEffectiveness } from './effectiveness'

const poly701504: Market = {
  marketId: 'POLY-701504',
  title: '↓ 25,000',
  status: 'open',
  result: null,
  tradable: true,
  openTime: '1764011237',
  closeTime: '1798779600',
  rulesPrimary:
    'This market will immediately resolve to "Yes" if any Binance 1 minute candle for Bitcoin (BTC/USDT) between November 24, 2025, 14:00 and December 31, 2026, 23:59 in the ET timezone has a final "Low" price equal to or lower than the price specified in the title. Otherwise, this market will resolve to "No."\n\n' +
    'The resolution source for this market is Binance, specifically the BTC/USDT "Low" prices available at https://www.binance.com/en/trade/BTC_USDT, with the chart settings on "1m" for one-minute candles selected on the top bar.\n\n' +
    'Please note that the outcome of this market depends solely on the price data from the Binance BTC/USDT trading pair. Prices from other exchanges, different trading pairs, or spot markets will not be considered for the resolution of this market.',
}

const btcUp75k: Market = {
  marketId: 'POLY-UP-75K',
  title: '↑ 75,000',
  status: 'open',
  result: null,
  tradable: true,
  openTime: '1764011237',
  closeTime: '1798779600',
  rulesPrimary:
    'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or above $75000; otherwise it resolves to NO.',
}

const levels25k = [{ ask: decimal('0.071'), size: decimal('5000') }]
const levels75k = [{ ask: decimal('0.12'), size: decimal('5000') }]

describe('adversarial hedge effectiveness and liquidation-risk invariants', () => {
  const btcLong: Exposure = {
    asset: 'BTC',
    lots: decimal('0.1', 4), // 0.1 BTC long
    exponent: 4,
    entry: decimal('45412'),
    reference: decimal('45412'),
    liquidation: null,
  }
  const rule25k = parseRule(poly701504)!

  it('Case 1 & Case 10: BTC long at $41,698.35 vs $25,000 touch contract (POLY-701504) refuses verified-hedge status and recalculates lower coverage at trigger', () => {
    const adverse = decimal('41698.35')
    // Loss at selected scenario: 0.1 * ($45,412 - $41,698.35) = $371.365
    const scenarioLoss = decimal('371.365')
    // Size to 100% of selected scenario loss ($371.37 net)
    const plan = size(levels25k, {
      budget: decimal('200'),
      targetBps: 10000n,
      loss: scenarioLoss,
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })

    // Adequately margined simulated 1x position so we specifically isolate the deeper-trigger defect
    const eff = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: protectiveSide(rule25k, btcLong)!,
      adversePrice: adverse,
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: {
        mode: 'simulated',
        liquidationPrice: null,
        simulatedEquityMicro: decimal('4541.20'), // 1x full collateral
      },
    })

    // Invariant: Must NOT be certified as a verified scenario-compatible hedge
    expect(eff.isVerifiedScenarioHedge).toBe(false)
    expect(eff.classification).toBe('extreme_move_delayed')
    expect(eff.deeperTrigger).toBe(true)
    expect(eff.triggersAtSelectedScenario).toBe(false)

    // Invariant: At $41,698.35 without prior touch, realized coverage is 0% (pays $0, loses outlay)
    expect(eff.scenarioRealizedCoverageBps).toBe(0n)
    expect(eff.scenarioPerpLoss).toBe(371_365_000n)

    // Invariant: At $25,000 trigger, loss is $2,041.20 (NOT $371.37!), and 100% at $41,698.35 collapses to ~18.19% at $25,000!
    expect(eff.triggerPerpLoss).toBe(2_041_200_000n)
    expect(eff.additionalLossToTrigger).toBe(1_669_835_000n)
    expect(eff.triggerCoverageBps).toBeGreaterThan(1800n)
    expect(eff.triggerCoverageBps).toBeLessThan(1830n) // ~18.19%
    expect(eff.triggerOutcomeIfPays).toBeLessThan(-1_660_000_000n) // Still loses ~$1,669.83 at $25,000
  })

  it('Case 2: Same BTC long when user updates scenario to $25,000 recalculates perpetual loss from $25,000 (never reusing $371.37)', () => {
    const triggerScenario = decimal('25000')
    const triggerLoss = decimal('2041.20')
    const plan = size(levels25k, {
      budget: decimal('500'),
      targetBps: 10000n,
      loss: triggerLoss,
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })

    const eff = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: 'YES',
      adversePrice: triggerScenario,
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: {
        mode: 'simulated',
        liquidationPrice: null,
        simulatedEquityMicro: decimal('4541.20'), // 1x full collateral
      },
    })

    expect(eff.triggersAtSelectedScenario).toBe(true)
    expect(eff.deeperTrigger).toBe(false)
    expect(eff.scenarioPerpLoss).toBe(2_041_200_000n)
    expect(eff.triggerPerpLoss).toBe(2_041_200_000n)
    expect(eff.additionalLossToTrigger).toBe(0n)
    expect(eff.triggerCoverageBps).toBeGreaterThanOrEqual(10000n)
    expect(eff.classification).toBe('scenario_compatible')
    expect(eff.liquidation.preservesPosition).toBe(false)
  })

  it('Case 3: BTC long with liquidation boundary ($35,000) before prediction trigger ($25,000) is classified Unsuitable for preserving position', () => {
    const plan = size(levels25k, {
      budget: decimal('200'),
      targetBps: 10000n,
      loss: decimal('2041.20'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })

    // Authoritative protocol liquidation at $35,000 vs $25,000 trigger
    const effProtocol = evaluateHedgeEffectiveness({
      position: { ...btcLong, liquidation: decimal('35000') },
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('25000'),
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: { mode: 'isolated', liquidationPrice: decimal('35000') },
    })

    expect(effProtocol.classification).toBe('unsuitable_liquidation')
    expect(effProtocol.isVerifiedScenarioHedge).toBe(false)
    expect(effProtocol.liquidation.status).toBe('precedes_trigger')
    expect(effProtocol.badgeLabel).toContain('Unsuitable')

    // Simulated 5x leveraged position ($908.24 margin) also fails before $25,000
    const effSim5x = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('41698.35'),
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: {
        mode: 'simulated',
        liquidationPrice: null,
        simulatedEquityMicro: decimal('908.24'), // 5x leverage
      },
    })

    expect(effSim5x.classification).toBe('unsuitable_liquidation')
    expect(effSim5x.isVerifiedScenarioHedge).toBe(false)
    expect(effSim5x.liquidation.status).toBe('simulated_precedes_trigger')
  })

  it('Case 4: Adequately margined BTC long still cannot claim liquidation preservation due to settlement timing', () => {
    const plan = size(levels25k, {
      budget: decimal('500'),
      targetBps: 10000n,
      loss: decimal('2041.20'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })

    const eff = evaluateHedgeEffectiveness({
      position: { ...btcLong, liquidation: decimal('15000') },
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('25000'),
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: { mode: 'isolated', liquidationPrice: decimal('15000') },
    })

    expect(eff.classification).toBe('scenario_compatible')
    expect(eff.liquidation.status).toBe('boundary_beyond_trigger')
    expect(eff.liquidation.preservesPosition).toBe(false)
    expect(eff.settlementLimitation).toContain('not immediate Phoenix margin')
    expect(eff.settlementLimitation).toContain('early resale before settlement is unverified')
  })

  it('Case 5: BTC short with prediction trigger ($75,000) substantially above adverse scenario ($50,000) is flagged Extreme move only', () => {
    const btcShort: Exposure = {
      asset: 'BTC',
      lots: -decimal('0.1', 4), // 0.1 BTC short
      exponent: 4,
      entry: decimal('45000'),
      reference: decimal('45000'),
      liquidation: null,
    }
    const rule75k = parseRule(btcUp75k)!
    const adverseUp = decimal('50000') // $500 loss at $50k; $3,000 loss at $75k!
    const plan = size(levels75k, {
      budget: decimal('200'),
      targetBps: 10000n,
      loss: decimal('500'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })

    const eff = evaluateHedgeEffectiveness({
      position: btcShort,
      rule: rule75k,
      side: protectiveSide(rule75k, btcShort)!,
      adversePrice: adverseUp,
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: {
        mode: 'simulated',
        liquidationPrice: null,
        simulatedEquityMicro: decimal('5000'), // sufficient simulated margin so we isolate trigger gap
      },
    })

    expect(eff.deeperTrigger).toBe(true)
    expect(eff.triggersAtSelectedScenario).toBe(false)
    expect(eff.classification).toBe('extreme_move_delayed')
    expect(eff.isVerifiedScenarioHedge).toBe(false)
    expect(eff.scenarioPerpLoss).toBe(500_000_000n)
    expect(eff.triggerPerpLoss).toBe(3_000_000_000n)
    expect(eff.additionalLossToTrigger).toBe(2_500_000_000n)
    expect(eff.scenarioRealizedCoverageBps).toBe(0n)
    expect(eff.triggerCoverageBps).toBeLessThan(1700n) // ~$500 / $3,000 = ~16.67%
  })

  it('Case 6: Unknown liquidation or margin state fails closed to Insufficient information (never assumes survival)', () => {
    const plan = size(levels25k, {
      budget: decimal('500'),
      targetBps: 10000n,
      loss: decimal('2041.20'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })

    const eff = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('25000'),
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: { mode: 'unknown', liquidationPrice: null },
    })

    expect(eff.classification).toBe('insufficient_info')
    expect(eff.isVerifiedScenarioHedge).toBe(false)
    expect(eff.liquidation.status).toBe('unknown')
    expect(eff.liquidation.label).toBe('Liquidation risk unknown')
  })

  it('Case 7: Cross-margin position with additional exposure withholds verified hedge status even when single-asset boundary looks safe', () => {
    const plan = size(levels25k, {
      budget: decimal('500'),
      targetBps: 10000n,
      loss: decimal('2041.20'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })

    const eff = evaluateHedgeEffectiveness({
      position: { ...btcLong, liquidation: decimal('15000') },
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('25000'),
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: {
        mode: 'cross',
        liquidationPrice: decimal('15000'),
        otherPositionsCount: 12,
        hasRestingOrders: true,
        hasSpotCollateral: true,
      },
    })

    expect(eff.liquidation.status).toBe('cross_margin_uncertain')
    expect(eff.classification).toBe('insufficient_info')
    expect(eff.isVerifiedScenarioHedge).toBe(false)
  })

  it('Case 8: Touch contract distinguishes prior-touch-and-recovery from no-prior-touch paths', () => {
    // Current price $41,698.35 is above $25,000, yet if priorTouch === 'yes', YES already won!
    expect(outcome(rule25k, 'YES', { price: decimal('41698.35'), complete: true, priorTouch: 'yes' })).toBe(true)
    // Whereas with no prior touch and closing/extreme staying at $41,698.35, YES resolves NO (false)
    expect(outcome(rule25k, 'YES', { price: decimal('41698.35'), complete: true, priorTouch: 'no' })).toBe(false)
    // And if priorTouch was already 'yes', baseEligible is false -> unsuitable_technical (cannot hedge future risk!)
    const effPriorTouch = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('41698.35'),
      plan: null,
      priorTouch: 'yes',
      baseEligible: false,
      liquidation: { mode: 'simulated', liquidationPrice: null, simulatedEquityMicro: decimal('4541.20') },
    })
    expect(effPriorTouch.classification).toBe('unsuitable_technical')
    expect(effPriorTouch.isVerifiedScenarioHedge).toBe(false)
  })

  it('Case 9: Explicitly discloses Phoenix mark-price vs Binance BTC/USDT reference divergence even when boundary is beyond trigger', () => {
    const liq = assessLiquidationRisk(btcLong, decimal('25000'), {
      mode: 'isolated',
      liquidationPrice: decimal('18000'),
    })
    expect(liq.status).toBe('boundary_beyond_trigger')
    expect(liq.detail).toContain('Phoenix mark price and Binance BTC/USDT can diverge')
    expect(liq.preservesPosition).toBe(false)
  })

  it('Case 11: Correctly respects assumed fees, finite order-book depth, and $5 venue minimum under deep trigger', () => {
    // Shallow book (100 contracts) + $100 budget + 1% fee
    const shallow = [{ ask: decimal('0.071'), size: decimal('100') }]
    const plan = size(shallow, {
      budget: decimal('100'),
      targetBps: 10000n,
      loss: decimal('2041.20'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })
    expect(plan.contracts).toBe(decimal('100'))
    expect(plan.cost).toBe(decimal('7.10'))
    expect(plan.fees).toBe(decimal('0.071'))

    // Sub-$5 budget produces zero contracts (venue minimum respected)
    const subMin = size(shallow, {
      budget: decimal('4'),
      targetBps: 10000n,
      loss: decimal('2041.20'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })
    expect(subMin.contracts).toBe(0n)
    expect(subMin.suitable).toBe(false)

    const effSubMin = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('25000'),
      plan: subMin,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: { mode: 'simulated', liquidationPrice: null, simulatedEquityMicro: decimal('4541.20') },
    })
    expect(effSubMin.classification).toBe('unsuitable_technical')
  })

  it('Case 12: Linear P&L invariant never double-multiplies fixed position quantity by leverage', () => {
    // Same 0.1 BTC long at 1x vs 10x leverage has IDENTICAL perpetual P&L at $41,698.35 and $25,000;
    // leverage changes ONLY liquidation risk!
    const plan = size(levels25k, {
      budget: decimal('200'),
      targetBps: 10000n,
      loss: decimal('371.365'),
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })
    const eff1x = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('41698.35'),
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: { mode: 'simulated', liquidationPrice: null, simulatedEquityMicro: decimal('4541.20') },
    })
    const eff10x = evaluateHedgeEffectiveness({
      position: btcLong,
      rule: rule25k,
      side: 'YES',
      adversePrice: decimal('41698.35'),
      plan,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: { mode: 'simulated', liquidationPrice: null, simulatedEquityMicro: decimal('454.12') },
    })

    // Exact same linear P&L
    expect(eff1x.scenarioPerpLoss).toBe(eff10x.scenarioPerpLoss)
    expect(eff1x.triggerPerpLoss).toBe(eff10x.triggerPerpLoss)
    // Different liquidation classification!
    expect(eff1x.liquidation.status).toBe('simulated_survives_assumed')
    expect(eff10x.liquidation.status).toBe('simulated_precedes_trigger')
    expect(eff10x.classification).toBe('unsuitable_liquidation')
  })

  it('Phase 4 Reference Case: 0.1 BTC long at $47,318 (2x), scenario $42,586.20 ($473.18 loss) vs POLY-1343219 $20,000 trigger ($2,731.80 loss) with live 525-contract book', () => {
    const refPos: Exposure = {
      asset: 'BTC',
      lots: decimal('0.1', 4),
      exponent: 4,
      entry: decimal('47318'),
      reference: decimal('47318'),
      liquidation: null,
    }
    const rule20k = parseRule({
      ...poly701504,
      marketId: 'POLY-1343219',
      title: '↓ 20,000',
    })!
    // Exact observed live POLY-1343219 order book (525.00 contracts total)
    const live20kLevels = [
      { ask: 38000n, size: 5_000_000n },
      { ask: 39000n, size: 105_000_000n },
      { ask: 40000n, size: 250_000_000n },
      { ask: 45000n, size: 110_000_000n },
      { ask: 46000n, size: 55_000_000n },
    ]
    const scenarioPrice = decimal('42586.20')
    const scenarioLoss = decimal('473.18')
    const triggerLoss = decimal('2731.80')
    const simEquity2x = decimal('2365.90') // $4,731.80 / 2x

    // Basis A: 100% of selected scenario loss ($473.18) with $100 budget
    const planScenario = size(live20kLevels, {
      budget: decimal('100'),
      targetBps: 10000n,
      loss: scenarioLoss,
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })
    const effScenario = evaluateHedgeEffectiveness({
      position: refPos,
      rule: rule20k,
      side: 'YES',
      adversePrice: scenarioPrice,
      plan: planScenario,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: {
        mode: 'simulated',
        liquidationPrice: null,
        simulatedEquityMicro: simEquity2x,
        simulatedMaintenanceBps: 250n,
      },
    })

    // Exact modeled liquidation boundary for 2x ($2,365.90 margin, 2.5% MM): ~$24,265.64 > $20,000 trigger!
    expect(effScenario.liquidation.status).toBe('simulated_precedes_trigger')
    expect(Number(effScenario.liquidation.boundaryPrice) / 1e6).toBeCloseTo(24265.64, 1)
    expect(effScenario.classification).toBe('unsuitable_liquidation')
    expect(effScenario.scenarioPerpLoss).toBe(473_180_000n)
    expect(effScenario.triggerPerpLoss).toBe(2_731_800_000n)
    expect(effScenario.scenarioRealizedCoverageBps).toBe(0n) // 0% if BTC stops at $42,586.20

    // Basis B: 100% of theoretical trigger loss ($2,731.80) against live 525-contract book
    const planTriggerLive = size(live20kLevels, {
      budget: decimal('500'),
      targetBps: 10000n,
      loss: triggerLoss,
      minOrder: decimal('5'),
      maxOrder: null,
      feeBps: 100n,
    })
    // Observed live depth caps at all 525.00 YES contracts -> $503.02 attainable net (18.41% of $2,731.80, NOT 100%!)
    expect(planTriggerLive.contracts).toBe(525_000_000n)
    expect(planTriggerLive.estimatedCoverageBps).toBeLessThan(1900n) // ~18.41%
    const effTrigger = evaluateHedgeEffectiveness({
      position: refPos,
      rule: rule20k,
      side: 'YES',
      adversePrice: scenarioPrice,
      plan: planTriggerLive,
      priorTouch: 'no',
      baseEligible: true,
      liquidation: {
        mode: 'simulated',
        liquidationPrice: null,
        simulatedEquityMicro: simEquity2x,
        simulatedMaintenanceBps: 250n,
      },
    })
    expect(effTrigger.classification).toBe('unsuitable_liquidation')
    expect(effTrigger.isVerifiedScenarioHedge).toBe(false)
    expect(effTrigger.triggerOutcomeIfPays).toBeLessThan(-2_200_000_000n) // ~$2,228.78 remaining loss even if it survives & pays
  })
})
