import {describe,expect,it} from 'vitest'
import {decimal,size} from '../risk/engine'
import {budgetSliderRange,describeProtectionConstraint,formatContracts,formatUsdMicro} from './protection-calculator'

describe('protection calculator constraint explanations and sizing consistency', () => {
  const levels = [{ ask: decimal('0.238'), size: decimal('1000') }]
  const minOrder = decimal('5')
  const feeBps = 100n

  it('scales target net protection, cost, and contracts across 25%, 50%, 75%, and 100% offset', () => {
    const loss = decimal('46.42')
    const budget = decimal('70')
    const results = [25, 50, 75, 100].map(pct => {
      const plan = size(levels, {
        budget,
        targetBps: BigInt(pct * 100),
        loss,
        minOrder,
        maxOrder: null,
        feeBps,
      })
      const outlay = plan.cost + plan.fees
      const attainable = plan.contracts > outlay ? plan.contracts - outlay : 0n
      const explanation = describeProtectionConstraint({
        mode: 'Coverage',
        lossMicro: loss,
        desiredNetMicro: plan.desiredNetPayout,
        targetPct: pct,
        budgetMicro: budget,
        outlayMicro: outlay,
        contractsMicro: plan.contracts,
        attainableNetMicro: attainable,
        excessive: plan.excessive,
        minOrderMicro: minOrder,
        depthContractsMicro: decimal('1000'),
        depthNetMicro: decimal('759.62'),
        side: 'YES',
        quoteChanged: false,
      })
      return { pct, plan, outlay, attainable, explanation }
    })

    // 25% of $46.42 = $11.605 -> ~$3.67 cost < $5 venue minimum, so venue minimum overhedge applies
    expect(results[0].plan.desiredNetPayout).toBe(11_605_000n)
    expect(results[0].explanation.kind).toBe('venue_min_overhedge')

    // 50%, 75%, 100% all exceed $5 minimum and increase monotonically
    expect(results[1].plan.desiredNetPayout).toBe(23_210_000n)
    expect(results[2].plan.desiredNetPayout).toBe(34_815_000n)
    expect(results[3].plan.desiredNetPayout).toBe(46_420_000n)
    expect(results[1].outlay).toBeLessThan(results[2].outlay)
    expect(results[2].outlay).toBeLessThan(results[3].outlay)
    expect(results[3].explanation.kind).toBe('target_reached')
    expect(results[3].explanation.unusedBudgetMicro).toBe(budget - results[3].outlay)
    expect(results[3].explanation.detail).toContain('is not needed')
  })

  it('leaves additional budget unused once 100% target is reached and explains why figures stop changing', () => {
    const loss = decimal('46.42')
    const p20 = size(levels, { budget: decimal('20'), targetBps: 10000n, loss, minOrder, maxOrder: null, feeBps })
    const p40 = size(levels, { budget: decimal('40'), targetBps: 10000n, loss, minOrder, maxOrder: null, feeBps })
    const p70 = size(levels, { budget: decimal('70'), targetBps: 10000n, loss, minOrder, maxOrder: null, feeBps })

    expect(p20.contracts).toBe(p40.contracts)
    expect(p40.contracts).toBe(p70.contracts)
    expect(p20.cost + p20.fees).toBe(p70.cost + p70.fees)

    const outlay = p70.cost + p70.fees
    const explanation = describeProtectionConstraint({
      mode: 'Budget',
      lossMicro: loss,
      desiredNetMicro: p70.desiredNetPayout,
      targetPct: 100,
      budgetMicro: decimal('70'),
      outlayMicro: outlay,
      contractsMicro: p70.contracts,
      attainableNetMicro: p70.contracts - outlay,
      excessive: p70.excessive,
      minOrderMicro: minOrder,
      depthContractsMicro: decimal('50'),
      depthNetMicro: decimal('38'),
      side: 'YES',
      quoteChanged: false,
    })

    // Even when entered budget ($70) > shallow book, target is already reached so NO liquidity warning fires
    expect(explanation.kind).toBe('target_reached')
    expect(explanation.shortfallMicro).toBe(0n)
    expect(explanation.unusedBudgetMicro).toBe(decimal('70') - outlay)
    expect(explanation.detail).toContain('Increasing the budget further will not change the estimated purchase.')
  })

  it('distinguishes requested vs attainable protection when budget limits coverage', () => {
    const loss = decimal('46.42')
    const budget = decimal('10')
    const plan = size(levels, { budget, targetBps: 10000n, loss, minOrder, maxOrder: null, feeBps })
    const outlay = plan.cost + plan.fees
    const attainable = plan.contracts - outlay

    expect(outlay).toBeLessThanOrEqual(budget)
    expect(attainable).toBeLessThan(plan.desiredNetPayout)

    const explanation = describeProtectionConstraint({
      mode: 'Coverage',
      lossMicro: loss,
      desiredNetMicro: plan.desiredNetPayout,
      targetPct: 100,
      budgetMicro: budget,
      outlayMicro: outlay,
      contractsMicro: plan.contracts,
      attainableNetMicro: attainable,
      excessive: plan.excessive,
      minOrderMicro: minOrder,
      depthContractsMicro: decimal('1000'),
      depthNetMicro: decimal('759.62'),
      side: 'YES',
      quoteChanged: false,
    })

    expect(explanation.kind).toBe('budget')
    expect(explanation.title).toBe('Budget limits protection')
    expect(explanation.shortfallMicro).toBe(plan.desiredNetPayout - attainable)
    expect(explanation.detail).toContain('shortfall')
  })

  it('reports market liquidity constraint when visible depth cannot satisfy target', () => {
    const shallow = [{ ask: decimal('0.238'), size: decimal('40') }]
    const loss = decimal('46.42')
    const budget = decimal('70')
    const plan = size(shallow, { budget, targetBps: 10000n, loss, minOrder, maxOrder: null, feeBps })
    const outlay = plan.cost + plan.fees
    const attainable = plan.contracts - outlay

    const explanation = describeProtectionConstraint({
      mode: 'Coverage',
      lossMicro: loss,
      desiredNetMicro: plan.desiredNetPayout,
      targetPct: 100,
      budgetMicro: budget,
      outlayMicro: outlay,
      contractsMicro: plan.contracts,
      attainableNetMicro: attainable,
      excessive: plan.excessive,
      minOrderMicro: minOrder,
      depthContractsMicro: decimal('40'),
      depthNetMicro: attainable,
      side: 'YES',
      quoteChanged: true,
    })

    expect(explanation.kind).toBe('liquidity')
    expect(explanation.title).toBe('Market liquidity limits protection')
    expect(explanation.shortfallMicro).toBeGreaterThan(0n)
    expect(explanation.quoteNote).toContain('Market prices have changed.')
  })

  it('reports venue minimum when budget is below $5.00 and expands budget slider above full cost', () => {
    const loss = decimal('46.42')
    const budget = decimal('3')
    const plan = size(levels, { budget, targetBps: 10000n, loss, minOrder, maxOrder: null, feeBps })
    expect(plan.contracts).toBe(0n)

    const explanation = describeProtectionConstraint({
      mode: 'Budget',
      lossMicro: loss,
      desiredNetMicro: plan.desiredNetPayout,
      targetPct: 100,
      budgetMicro: budget,
      outlayMicro: 0n,
      contractsMicro: 0n,
      attainableNetMicro: 0n,
      excessive: false,
      minOrderMicro: minOrder,
      depthContractsMicro: decimal('1000'),
      depthNetMicro: decimal('759.62'),
      side: 'YES',
      quoteChanged: false,
    })

    expect(explanation.kind).toBe('venue_min')
    expect(explanation.detail).toContain('$5.00')

    const range = budgetSliderRange(decimal('14.68'), decimal('70'), decimal('238'))
    expect(range.min).toBe(0)
    expect(range.max).toBeGreaterThanOrEqual(70)
    expect(range.mid).toBe(range.max / 2)
    expect(formatContracts(decimal('61.11'))).toBe('61.11')
    expect(formatUsdMicro(decimal('46.42'))).toBe('$46.42')
  })

  it('never displays unqualified green Protection target reached for unsuitable, liquidation-risky, or untriggered contracts', () => {
    const loss = decimal('473.18')
    const budget = decimal('100')
    const live20kLevels = [
      { ask: 38000n, size: 5_000_000n },
      { ask: 39000n, size: 105_000_000n },
      { ask: 40000n, size: 250_000_000n },
      { ask: 45000n, size: 110_000_000n },
      { ask: 46000n, size: 55_000_000n },
    ]
    const plan = size(live20kLevels, { budget, targetBps: 10000n, loss, minOrder, maxOrder: null, feeBps })
    const outlay = plan.cost + plan.fees
    const attainable = plan.contracts - outlay

    const liqRes = describeProtectionConstraint({
      mode: 'Coverage',
      lossBasis: 'scenario',
      classification: 'unsuitable_liquidation',
      lossMicro: loss,
      desiredNetMicro: plan.desiredNetPayout,
      targetPct: 100,
      budgetMicro: budget,
      outlayMicro: outlay,
      contractsMicro: plan.contracts,
      attainableNetMicro: attainable,
      excessive: plan.excessive,
      minOrderMicro: minOrder,
      depthContractsMicro: 525_000_000n,
      depthNetMicro: 503_017_350n,
      side: 'YES',
      quoteChanged: false,
    })
    expect(liqRes.kind).toBe('conditional_target_reached')
    expect(liqRes.tone).toBe('warn')
    expect(liqRes.title).toContain('Conditional calculation only')
    expect(liqRes.title).not.toBe('Protection target reached')

    const delayedScenario = describeProtectionConstraint({
      mode: 'Coverage',
      lossBasis: 'scenario',
      classification: 'extreme_move_delayed',
      lossMicro: loss,
      desiredNetMicro: plan.desiredNetPayout,
      targetPct: 100,
      budgetMicro: budget,
      outlayMicro: outlay,
      contractsMicro: plan.contracts,
      attainableNetMicro: attainable,
      excessive: plan.excessive,
      minOrderMicro: minOrder,
      depthContractsMicro: 525_000_000n,
      depthNetMicro: 503_017_350n,
      side: 'YES',
      quoteChanged: false,
    })
    expect(delayedScenario.tone).toBe('warn')
    expect(delayedScenario.title).toContain('does not trigger at your scenario')

    const unknownLiq = describeProtectionConstraint({
      mode: 'Coverage',
      lossBasis: 'trigger',
      classification: 'insufficient_info',
      lossMicro: loss,
      desiredNetMicro: plan.desiredNetPayout,
      targetPct: 100,
      budgetMicro: budget,
      outlayMicro: outlay,
      contractsMicro: plan.contracts,
      attainableNetMicro: attainable,
      excessive: plan.excessive,
      minOrderMicro: minOrder,
      depthContractsMicro: 525_000_000n,
      depthNetMicro: 503_017_350n,
      side: 'YES',
      quoteChanged: false,
    })
    expect(unknownLiq.tone).toBe('warn')
    expect(unknownLiq.title).toContain('liquidation risk unknown')
  })
})
