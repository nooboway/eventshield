import {expect,it} from 'vitest'
import {decimal,baseUnits,size,asks,touch,scenario,exposure,M,assess,type Exposure} from './engine'
const p:Exposure={asset:'BTC',lots:10n,exponent:4,entry:60000n*M,reference:59000n*M,liquidation:null}
it.each([-2,0,4,18])('round trips large signed lots at exponent %i',e=>{for(const n of [-12345678901234567891n,0n,1n])expect(decimal(baseUnits(n,e),e)).toBe(n)})
it('rejects off-grid decimals and non-finite values',()=>{for(const s of ['0.001','NaN','1e5'])expect(()=>decimal(s,2)).toThrow()})
it('retains native lots and PnL direction',()=>{expect(exposure(p).unrealized).toBe(-M);expect(exposure({...p,lots:-10n}).unrealized).toBe(M)})
it('distinguishes missing path, near miss, recovery and ongoing window',()=>{
 expect(touch(true,55n,null,true)).toBe(null);expect(touch(true,55n,56n,true)).toBe(false);expect(touch(false,70n,71n,false)).toBe(true);expect(touch(true,55n,56n,false)).toBe(null)
 const s=scenario(p,p.reference,{cost:M,fees:1n,contracts:2n*M},true,'touch then recovery');expect(s.combined).toBe(M-1n);expect(s.coverageBps).toBe(null)
})
const config={budget:6n*M,loss:100n*M,targetBps:10000n,minOrder:5n*M,maxOrder:null,feeBps:100n}
it('sweeps levels respecting budget, fee and dust',()=>{
 const levels=asks([['40','20'],['50','2.001']]);const s=size(levels,config)
 expect(s.cost+s.fees).toBeLessThanOrEqual(config.budget);expect(s.cost).toBeGreaterThan(M);expect(s.contracts%10000n).toBe(0n);expect(s.highPremium).toBe(true)
 expect(size(levels,{...config,budget:M}).contracts).toBe(0n);expect(size([],config).contracts).toBe(0n)
 expect(()=>size(levels,{...config,targetBps:-1n})).toThrow()
})
const market={marketId:'test',title:'↓ 55,000',rulesPrimary:'any Binance 1 minute candle for Bitcoin (BTC/USDT) with a final "Low" price equal to or lower than',status:'open',result:null,openTime:'1',closeTime:'300'}
it.each([{status:'closed'},{tradable:false},{result:'yes'},{closeTime:'100'},{rulesPrimary:'unparsed'}])('rejects unavailable or ambiguous child %o',change=>{
 expect(assess({...market,...change},p,[{ask:M/2n,size:M}],100,200,100).eligible).toBe(false)
})
