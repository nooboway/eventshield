import {request} from '../src/venues/jupiter'
import {phoenix} from '../src/venues/phoenix'
import {assess,asks,decimal,size,scenario,value,type Market} from '../src/risk/engine'
import {outcome,parseRule} from '../src/risk/resolution'
import {setTimeout as delay} from 'node:timers/promises'
const reference=decimal(String((await phoenix().book('BTC')).asks[0][0]))
for(const [id,lots] of [['POLY-701501',100n],['POLY-701496',-100n]] as const){
 await delay(2200)
 const m=await request<Market>('/markets/'+id)
 await delay(2200)
 const book=await request<{no_dollars:string[][]}>('/orderbook/'+id)
 const levels=asks(book.no_dollars,'dollars'),now=Math.floor(Date.now()/1000)
 const p={asset:'BTC',lots,exponent:4,entry:null,reference,liquidation:null}
 const r=parseRule(m)
 if(!r||!m.rulesPrimary.includes('between November 24, 2025, 14:00 and December 31, 2026, 23:59 in the ET timezone'))throw Error('Unrecognized observation window')
 const horizon={observationStart:Date.parse('2025-11-24T14:00:00-05:00')/1000,observationEnd:Date.parse('2026-12-31T23:59:00-05:00')/1000,acquired:now,protectStart:now,protectEnd:now+86400,expiry:Number(m.closeTime),cashAvailable:null,hedgeExit:null,priorTouch:'unknown' as const}
 const quality=assess(m,p,levels,now,horizon.protectEnd,now,horizon)
 const conditional=assess(m,p,levels,now,horizon.protectEnd,now,{...horizon,priorTouch:'no'})
 const plan=conditional.eligible?size(levels,{budget:10_000_000n,minOrder:5_000_000n,maxOrder:null,loss:-value(p,r.threshold-reference),targetBps:10000n,feeBps:100n}):null
 const stress=plan&&quality.side?scenario(p,r.threshold,plan,outcome(r,quality.side,{price:r.threshold,priorTouch:'no',complete:false}),'Hypothetical Binance touch coincides with Phoenix threshold'):null
 console.log(JSON.stringify({id,now,p,quality,top:levels[0],conditional:'Assume no pre-acquisition touch; fee 1%; position simulated',plan,stress},(_,v)=>typeof v==='bigint'?String(v):v))
}
