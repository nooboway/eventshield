import {expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {M,assess,size,scenario,type Exposure} from './engine'
import {parseRule,protectiveSide,outcome,horizonIssues,type Horizon} from './resolution'
import {frontier} from './portfolio'
const long:Exposure={lots:1n,exponent:0,asset:'BTC',entry:null,reference:60n*M,liquidation:null}
const short={...long,lots:-1n}
const h:Horizon={observationStart:10,acquired:10,protectStart:10,protectEnd:100,observationEnd:100,expiry:101,hedgeExit:null,cashAvailable:null,priorTouch:'unknown'}
const market={title:'terminal',marketId:'fixture',status:'open',tradable:true,result:null,openTime:'1',closeTime:'101',rulesPrimary:''}
it.each([['above',55,long,'NO',true],['below',65,short,'NO',true],['at or below',55,long,'YES',true],['at or above',65,short,'YES',true]] as const)('terminal %s at %i: correct side and equality', (op,t,p,expected,win)=>{
 const m={...market,rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is '+op+' $'+t+'; otherwise it resolves to NO.'}
 const r=parseRule(m)!
 expect(protectiveSide(r,p)).toBe(expected)
 expect(assess(m,p,[{ask:M/2n,size:M}],10,100,10,h,expected).eligible).toBe(true)
 expect(outcome(r,expected,{price:BigInt(t)*M,complete:true,priorTouch:'unknown'})).toBe(win)
 expect(outcome(r,expected,{price:BigInt(t)*M,complete:false,priorTouch:'yes'})).toBeNull()
 expect(parseRule({...m,rulesPrimary:m.rulesPrimary+' Except on Sundays.'})).toBeNull()
})
it('a recovery after the opposite touch defeats a complementary touch hedge',()=>{
 const r={kind:'touch' as const,asset:'BTC',threshold:55n*M,down:false,inclusive:true}
 expect(protectiveSide(r,long)).toBeNull()
 expect(outcome(r,'NO',{price:40n*M,complete:true,priorTouch:'yes'})).toBe(false)
 expect(outcome(r,'NO',{price:40n*M,complete:true,priorTouch:'unknown'})).toBeNull()
})
it('isolates pre-acquisition history and settlement from expiry',()=>{
 const r={kind:'touch' as const,asset:'BTC',threshold:55n*M,down:true,inclusive:true}
 for(const priorTouch of ['yes','unknown'] as const)expect(horizonIssues(r,{...h,observationStart:1,priorTouch})).not.toEqual([])
 expect(horizonIssues(r,{...h,observationStart:1,priorTouch:'no'})).toEqual([])
 expect(horizonIssues(r,{...h,hedgeExit:40})).not.toEqual([])
 expect(horizonIssues({...r,kind:'terminal'},{...h,protectEnd:50})).not.toEqual([])
})
it('venue minimum overhedges cannot dominate otherwise suitable plans',()=>{
 const plan=size([{ask:M/10n,size:1000n*M}],{budget:10n*M,minOrder:5n*M,maxOrder:null,feeBps:0n,targetBps:10000n,loss:6n*M})
 expect(plan.estimatedCoverageBps).toBe(75000n);expect(plan.excessNetPayout).toBe(39n*M)
 const a={id:'candidate',costWithFees:5n*M,residuals:[0n],basisGroup:'btc',horizon:h,...plan}
 expect(frontier([a])).toEqual([])
 const b={...a,suitable:true},c={...b,costWithFees:9n*M,horizon:{...h,expiry:110}}
 expect(frontier([b,c])).toHaveLength(2)
})
it('historical rules preserve long and short path dependence in the financial engine',()=>{
 const lines=readFileSync('docs/evidence/wsl-local.ndjson','utf8').trim().split('\n').map(x=>JSON.parse(x))
 const events=lines.find(x=>x.check==='Jupiter crypto').value.data
 for(const [id,p,extreme] of [['POLY-701501',long,54000],['POLY-701496',short,101000]] as const){
   const m=events.flatMap((e:{markets:unknown[]})=>e.markets).find((m:{marketId:string})=>m.marketId===id)
   const r=parseRule(m)!
   expect(protectiveSide(r,{...p,reference:60000n*M})).toBe('YES')
   const won=outcome(r,'YES',{price:BigInt(extreme)*M,complete:false,priorTouch:'no'})
   expect(scenario(p,p.reference,{contracts:2n*M,cost:M,fees:0n},won,'touch then recover').combined).toBe(M)
 }
})

