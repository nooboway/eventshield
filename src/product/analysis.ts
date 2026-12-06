import {phoenix} from '../venues/phoenix'
import {jupiter,request} from '../venues/jupiter'
import {asks,decimal,value,scenario,type Market,type Exposure} from '../risk/engine'
import {protectiveSide,parseRule,outcome} from '../risk/resolution'
import {protectionEstimate} from '../risk/protection'
import {verifyHistory,observationWindow} from './history'
import {cached} from './cache'
export type SupportedAsset = 'BTC' | 'ETH' | 'SOL'
export function normalizeAsset(raw:string|null|undefined):SupportedAsset{
 return raw==='ETH'||raw==='SOL'?raw:'BTC'
}
export const reference=(asset:SupportedAsset='BTC')=>cached('phoenix/'+asset,10000,async()=>({price:String((await phoenix().book(asset)).asks[0][0]),at:Date.now(),asset}))
export const simulationReference=(asset:SupportedAsset='BTC')=>cached('phoenix/'+asset+'/mid',10000,async()=>{
 const book=await phoenix().book(asset)
 const bid=decimal(String(book.bids[0]?.[0])),ask=decimal(String(book.asks[0]?.[0]))
 if(bid<=0n||ask<bid)throw Error('Two-sided Phoenix price unavailable')
 const mid=(bid+ask)/2n
 return {price:String(mid/1000000n)+'.'+String(mid%1000000n).padStart(6,'0'),at:Date.now(),asset}
})
export async function discovery(){
 return cached('events/crypto',15000,async()=>{
 const page=await jupiter.events('crypto')
 return page.data.flatMap(e=>e.markets.map(m=>({...m,eventId:e.eventId})))
 })
}
export async function analysis(q:URLSearchParams){
 const id=q.get('id')??''
 const market=await cached('market/'+id,10000,()=>request<Market>('/markets/'+encodeURIComponent(id)))
 const rule=parseRule(market)
 if(!rule)throw Error('Unsupported resolution grammar')
 const ref=await reference()
 const p:Exposure={asset:'BTC',lots:decimal(q.get('qty')||'0.1',4)*(q.get('side')==='short'?-1n:1n),exponent:4,entry:null,reference:decimal(ref.price),liquidation:null}
 const side=protectiveSide(rule,p)
 if(!side)throw Error('Outcome does not protect this position direction')
 const win=observationWindow(market.rulesPrimary)
 const cutoff=Math.floor(Date.now()/60000)*60000
 const history=rule.kind==='touch'&&win?await verifyHistory(win.start,Math.min(cutoff,win.end),rule.threshold,rule.down):null
 const raw=await cached('book/'+id,8000,async()=>({data:await request<{no_dollars:string[][];yes_dollars:string[][]}>('/orderbook/'+encodeURIComponent(id)),time:Date.now()}))
 const levels=asks(side==='YES'?raw.data.no_dollars:raw.data.yes_dollars,'dollars')
 const now=Math.floor(Date.now()/1000),days=Number(q.get('days')||1)
 if(!Number.isFinite(days)||days<=0||days>365)throw Error('Invalid horizon')
 const horizon={observationStart:win?win.start/1000:Number(market.openTime),observationEnd:win?win.end/1000:Number(market.closeTime),expiry:Number(market.closeTime),acquired:now,protectStart:now,protectEnd:now+Math.round(days*86400),hedgeExit:null,cashAvailable:null,priorTouch:history?.state==='prior_touch_verified'?'yes' as const:history?.state==='no_prior_touch_verified'?'no' as const:'unknown' as const}
 const loss=-value(p,rule.threshold-p.reference)
 const input={market,position:p,horizon,side,now,book:{kind:'indicative' as const,asOf:Math.floor(raw.time/1000),levels},limits:{budget:decimal(q.get('budget')||'250'),loss,targetBps:decimal(q.get('target')||'100',2),feeBps:decimal(q.get('fee')||'1',2),minOrder:5000000n,maxOrder:null}}
 const result=protectionEstimate(input)
 if(history?.state==="no_prior_touch_verified" && Math.floor(Date.now()/60000)*60000>history.cutoff){result.suitable=false;result.quality.reasons.push("History cutoff is stale; refresh verification")}
 const conditional=horizon.priorTouch==='unknown'&&rule.kind==='touch'?protectionEstimate({...input,horizon:{...horizon,priorTouch:'no'}}):result
 const plan='value' in conditional.indicative?conditional.indicative.value:null
 const delta=rule.threshold-p.reference
 const cases=[['Threshold',rule.threshold,rule.threshold,true],['Near miss',p.reference+delta/2n,p.reference+delta/2n,true],['Touch & recover',p.reference,rule.threshold,true],['Beyond threshold',p.reference+delta*2n,p.reference+delta*2n,true],['Favorable',p.reference-delta,p.reference,true],['Expiry without touch',p.reference,p.reference,true],['Early close',p.reference+delta/2n,null,false],['Liquidation before settlement',rule.threshold,null,false]] as const
 return {market,side,ref,history,plan,netWinning:plan?plan.contracts-plan.cost-plan.fees:null,result,loss,levels:levels.slice(0,5),cases:plan?cases.filter(x=>x[1]>0n).map(([name,price,extreme,complete])=>({name,...scenario(p,price,plan,outcome(rule,side,{price:rule.kind==='terminal'?price:extreme,complete,priorTouch:'no'}),'Hypothetical aligned Binance path; no prior touch; eventual settlement')})):[]}
}


