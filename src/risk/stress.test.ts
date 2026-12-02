import {it,expect} from 'vitest'
import {stress,reconcileCoverage} from './stress'
import {frontier} from './portfolio'
import {M,asks,size} from './engine'
const p={asset:'BTC',lots:1n,exponent:0,entry:null,reference:100n*M,liquidation:null}
const fill={contracts:10n*M,cost:6n*M,fees:0n}
const base={exitPrice:90n*M,lifecycle:'liquidated' as const,eventWon:true,settlement:'pending' as const,assumption:'Independent oracle crossed threshold'}
it('withholds pending settlement cash after liquidation',()=>{
 const s=stress(p,fill,base,'direct',null,1n);expect(s.cashReceived).toBe(0n);expect(s.combined).toBe(-6n*M);expect(s.warnings).toContain('Insufficient or unknown withdrawable collateral')
})
it('requires conditional macro assumptions',()=>expect(()=>stress(p,fill,base,'indirect',null,0n)).toThrow())
it('requires fill evidence and handles no loss',()=>{expect(()=>reconcileCoverage(fill,M,'')).toThrow();expect(reconcileCoverage(fill,0n,'fixture').actualConditionalCoverageBps).toBe(null)})
it('preserves cheaper but worse alternatives and different horizons',()=>{
 const a={id:'a',costWithFees:1n,residuals:[9n],basisGroup:'short'},b={...a,id:'b',costWithFees:2n,residuals:[5n]}
 expect(frontier([a,b,{...b,id:'dominated',residuals:[10n]},{...b,id:'long',basisGroup:'long'}]).map(x=>x.id)).toEqual(['a','b','long'])
})
it('rejects crossed units and uses dollar fractional ticks',()=>{
 expect(asks([['0.753','1.05']],'dollars')).toEqual([{ask:247000n,size:1050000n}])
 expect(()=>asks([['1.01','1']],'dollars')).toThrow()
})
it('obeys a market cap and increases to a valid minimum order',()=>{
 const s=size([{ask:M/2n,size:100n*M}],{loss:1n*M,targetBps:10000n,budget:10n*M,minOrder:5n*M,maxOrder:5n*M,feeBps:0n})
 expect(s.cost).toBe(5n*M);expect(s.contracts).toBe(10n*M)
})
