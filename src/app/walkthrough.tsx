'use client'
import {useEffect,useState} from 'react'
import {decimal,exposure,value,size,scenario,type Exposure,type Market} from '../risk/engine'
import {parseRule,protectiveSide,outcome,type Horizon} from '../risk/resolution'
import {protectionEstimate} from '../risk/protection'
import {Chart,usd} from './chart'
import {useRead} from './read'
import type {analysis} from '../product/analysis'

type Wire<T>=T extends bigint?string:T extends object?{[K in keyof T]:Wire<T[K]>}:T
type Seed={qty:string;side:string;entry?:string;reference?:string;observed?:boolean}
type Review=(id:string,budget:string,target:string)=>void
const money=(n:bigint|null)=>usd(n===null?null:String(n))
function positive(input:string,places=6){
 if(input.length>20)return null
 try{const v=decimal(input,places);return v>0n?v:null}catch{return null}
}
function numberField(label:string,v:string,set:(s:string)=>void){
 return <label>{label}<input type="number" min="0" step="any" value={v} onChange={e=>set(e.target.value)}/></label>
}
export function Walkthrough({finish,seed,review}:{finish:()=>void;seed?:Seed;review?:Review}){
 const [reset,R]=useState(0)
 return <Explorer key={reset} reset={()=>R(reset+1)} finish={finish} seed={seed} review={review}/>
}
function Explorer({reset,finish,seed,review}:{reset:()=>void;finish:()=>void;seed?:Seed;review?:Review}){
 const [clock,tick]=useState(0)
 useEffect(()=>{const timer=setInterval(()=>tick(n=>n+1),15000);return()=>clearInterval(timer)},[])
 const ref=useRead<{price:string;at:number}>('view=reference&sample=1&r='+Math.floor(clock/4))
 const [step,S]=useState(0),[direction,D]=useState(seed?.side??'long'),[qty,Q]=useState(seed?.qty??'0.1')
 const [move,M]=useState(8)
 const [manual,F]=useState(seed?.reference??''),[entry,E]=useState(seed?.entry??''),[adverse,A]=useState(''),[closing,C]=useState(''),[extreme,X]=useState(''),[leverage,L]=useState('2')
 const [marketId,I]=useState(''),[target,T]=useState('50'),[budget,B]=useState('100'),[mode,V]=useState('Coverage'),[anchor,K]=useState(60000),[source,Z]=useState(seed?.observed?'Phoenix position snapshot':'')
 const reference=manual||ref.data?.price||'60000',down=direction==='long',suggested=String(Number((Number(reference)*(1+(down?-move:move)/100)).toFixed(6)))
 const adversePrice=adverse||suggested,exitPrice=closing||adversePrice
 const r=positive(reference),e=positive(entry||reference),q=positive(qty,4),ap=positive(adversePrice),exit=positive(exitPrice)
 const p:Exposure|null=r&&e&&q?{asset:'BTC',reference:r,entry:seed?.observed&&!entry?null:e,lots:q*(down?1n:-1n),exponent:4,liquidation:null}:null
 const loss=p&&ap?-value(p,ap-p.reference):null
 const portfolio=p?exposure(p):null
 const markets=useRead<(Market&{pricing?:{buyYesPriceUsd?:string;buyNoPriceUsd?:string}})[]>(step?'view=events&sample=1':'')
 const live=(markets.data??[]).filter(m=>{const rule=m.rulesPrimary&&parseRule(m);const side=p&&rule&&protectiveSide(rule,p);return !!(side&&rule&&ap&&m.status==='open'&&m.result===null&&m.tradable!==false&&Number(m.closeTime)>Date.now()/1000&&outcome(rule,side,{price:ap,complete:true,priorTouch:'no'})===true)})
 const [now]=useState(()=>Math.floor(Date.now()/1000)),end=now+7*86400
 const fixtures=[0.05,0.1].map((distance,i)=>{
 const price=Math.max(1,Math.round(anchor*(1+(down?-distance:distance))))
 return {marketId:'sample-'+i,title:'BTC closes '+(down?'at or below ':'at or above ')+'$'+price,status:'open',result:null,tradable:true,openTime:String(now),closeTime:String(end),rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or '+(down?'below':'above')+' $'+price+'; otherwise it resolves to NO.'}
 })
 const market=[...fixtures,...live].find(m=>m.marketId===marketId)
 const fixture=marketId.startsWith('sample-')
 const rule=market&&parseRule(market),side=p&&rule&&protectiveSide(rule,p)
 const liveQuery=market&&!fixture&&side?new URLSearchParams({view:'analysis',id:market.marketId,qty,side:direction,budget:'100',target:'50',days:'1',fee:'1',r:String(Math.floor(clock/2))}).toString():''
 const observed=useRead<Wire<Awaited<ReturnType<typeof analysis>>>>(liveQuery)
 const evidence=observed.data
 const horizon:Horizon={observationStart:now,observationEnd:end,protectStart:now,protectEnd:end,acquired:now,expiry:end,hedgeExit:null,cashAvailable:null,priorTouch:'unknown'}
 const levels=fixture?[{ask:decimal(marketId==='sample-0'?'0.25':'0.12'),size:decimal(marketId==='sample-0'?'1200':'150')}]:evidence?.levels.map(l=>({ask:BigInt(l.ask),size:BigInt(l.size)}))??[]
 const fee=100n,b=positive(budget),t=mode==='Budget'?10000n:positive(target,2)
 const eligible=(fixture&&Date.now()/1000<end)||!!(evidence?.result.quality.eligible&&evidence.result.quality.reasons.length===0&&evidence.side===side&&(evidence.market.tradable===true||(evidence.market.tradable===undefined&&evidence.market.marketId.startsWith('POLY-'))))
 const asOf=evidence&&'asOf' in evidence.result.indicative?evidence.result.indicative.asOf:0
 const fresh=fixture||(asOf<=Date.now()/1000&&Date.now()/1000-asOf<=30&&Number(market?.closeTime)>Date.now()/1000&&(!evidence?.history||Math.floor(Date.now()/60000)*60000<=evidence.history.cutoff))
 const result=p&&market&&loss&&loss>0n&&side&&eligible&&fresh&&b&&t&&t<=10000n?protectionEstimate({market:fixture?market:evidence!.market,position:p,side,now:fixture?now:evidence!.result.horizon.acquired,horizon:fixture?horizon:evidence!.result.horizon,book:{kind:'indicative',asOf:fixture?now:asOf,levels},limits:{budget:b,targetBps:t,loss,minOrder:decimal('5'),maxOrder:null,feeBps:fee}}):null
 const plan=result&&'value' in result.indicative?result.indicative.value:null
 // A full-book sweep uses the same lot grid, per-level rounding and fee calculation as the plan.
 const depth=levels.reduce((sum,l)=>sum+l.size/10000n*10000n,0n)
 const limits={budget:depth*2n,loss:depth,targetBps:10000n,minOrder:decimal('5'),maxOrder:null,feeBps:fee}
 const capacity=depth>0n&&loss&&loss>0n&&eligible&&fresh?size(levels,limits):null
 const capCost=capacity?capacity.cost+capacity.fees:0n
 const capNet=capacity?capacity.contracts-capCost:0n
 const fullTarget=capacity&&loss?size(levels,{...limits,loss}):null
 const sliderMax=fullTarget?Number(fullTarget.cost+fullTarget.fees)/1e6:0
 const capBps=loss&&loss>0n?capNet*10000n/loss:0n
 const reason=!plan?'Suitability or price evidence pending':plan.warning?'Venue minimum would overhedge':!plan.contracts?'Venue minimum':plan.contracts===capacity?.contracts?'Order-book depth':plan.estimatedCoverageBps<plan.targetBps?'Spending limit and contract increments':plan.excessNetPayout>0n?'Target reached to contract precision':'Coverage target reached'
 const observation=rule?.kind==='touch'?positive(extreme):exit
 const pathValid=rule?.kind!=='touch'||(observation&&exit&&(rule.down?observation<=exit:observation>=exit))
 const row=p&&plan&&rule&&side&&exit&&pathValid?scenario(p,exit,plan,outcome(rule,side,{price:observation,complete:true,priorTouch:fixture?'unknown':evidence!.result.horizon.priorTouch}),'Aligned Phoenix and Binance scenario'):null
 const win=p&&plan&&ap?scenario(p,ap,plan,true,'Conditional win'):null,lose=p&&plan&&ap?scenario(p,ap,plan,false,'Conditional loss'):null
 const bank=positive(leverage)
 const pct=r&&ap?Number((ap-r)*(down?-10000n:10000n)/r)/100:0
 function selectMove(n:number){M(n);A('');C('')}
 const adverseHint=!ap?'Enter a positive BTC price.':down?'For a long, enter a price below the current reference.':'For a short, enter a price above the current reference.'

 return <section className="guide explorer"><small>Wallet-free analysis · {step?(market?'3 / 3 · Size your hedge':'2 / 3 · Find protection'):'1 / 3 · Your trade'}</small><h2>{step?(market?'How much protection do you want?':'Choose an event that could offset your loss'):'Define the trade you want to protect'}</h2>
 <div className="trade-banner"><div><small>Your BTC {direction}</small><b>{portfolio?money(portfolio.notional):'—'} exposure</b><span>{qty} BTC · Entry {money(p?.entry??null)} · Reference {money(r)}</span></div><div><small>If BTC {down?'falls':'rises'} to {money(ap)}</small><b>{loss&&loss>0n?money(loss)+' scenario loss':adverseHint}</b></div></div>
 {step>0&&<button onClick={()=>{S(0);I('')}}>Edit trade and risk</button>}
 {!step&&<>
 <div className="controls"><label>Direction<select value={direction} onChange={ev=>{D(ev.target.value);I('');A('');C('')}}><option>long</option><option>short</option></select></label>{numberField('Position size · BTC',qty,Q)}</div>
 <details><summary>Entry, reference and margin assumptions</summary><div className="controls">{numberField('Entry price · USD',entry||(seed?.observed?'':reference),E)}{numberField('Current reference · USD',reference,v=>{F(v);Z('')})}{numberField('Assumed leverage',leverage,L)}</div><p>Assumed initial margin {portfolio&&bank?money(portfolio.notional*1000000n/bank):'unknown'}. Loss can exceed margin. Liquidation depends on account collateral and maintenance requirements.</p>
 <p>{manual?(source||'User-supplied reference'):ref.data?'Phoenix BTC midpoint · observed '+new Date(ref.data.at).toLocaleString():ref.error?'Phoenix price unavailable · $60,000 simulation fallback':'Reading Phoenix price · $60,000 provisional example'}</p>
 <p>The simulation values either direction halfway between the best bid and ask. A close would sell a long into bids or buy back a short from asks. Actual fills depend on depth.</p></details>
 <fieldset><legend>What if BTC {down?'falls':'rises'}?</legend><p>Measure the change from the current reference of {money(r)}. Entry price determines unrealized P&L.</p>
 <label>Adverse move · % {down?'down':'up'}<input type="range" min="0.25" max={Math.max(25,pct)} step="0.25" value={Math.max(0.25,pct)} onChange={ev=>selectMove(Number(ev.target.value))}/></label>
 <div className="presets">{[2,5,8,10,20].map(n=><button key={n} aria-pressed={pct===n} onClick={()=>selectMove(n)}>{down?'−':'+'}{n}%</button>)}</div>
 {numberField('Adverse Phoenix price · USD',adversePrice,A)}</fieldset>
 </>}
 {!step?<button disabled={!loss||loss<=0n} onClick={()=>{K(Number(reference));Z(manual?source:ref.data?'Phoenix midpoint frozen at '+new Date(ref.data.at).toLocaleString():'Simulation fallback · no Phoenix price');F(reference);if(!seed?.observed)E(entry||reference);S(1)}}>Explore matching markets</button>:<>
 {!market&&<>
 {live.length>0&&<details open><summary>Compare Jupiter markets for this move</summary><p>These contracts match an aligned Binance move to {money(ap)}. A touch needs a qualifying candle within the window. A terminal contract needs the specified close. Select one to check history and current depth.</p>{live.map(m=>{
 const rule=parseRule(m)!,side=protectiveSide(rule,p!)!,quote=side==='YES'?m.pricing?.buyYesPriceUsd:m.pricing?.buyNoPriceUsd
 return <article key={m.marketId}><button onClick={()=>I(m.marketId)}>{m.title} · {side}</button><p>{rule.kind==='touch'?'Touch':'At close'} · Threshold {money(rule.threshold)} · Ends {new Date(Number(m.closeTime)*1000).toUTCString()} · Listed buy price {quote&&/^\d+$/.test(quote)?money(BigInt(quote)):'unavailable'}</p></article>
 })}</details>}
 <h3>Try a simulated market</h3><div className="hedge-options">{fixtures.map((m,i)=><button key={m.marketId} onClick={()=>I(m.marketId)}><small>Example · terminal price</small><b>{m.title}</b><span>YES costs {i?'$0.12':'$0.25'} per contract with {i?'150':'1,200'} assumed contracts available. Pays $1 if the Binance close meets the threshold at the hypothetical expiry on {new Date(end*1000).toUTCString()}.</span><span>{ap&&outcome(parseRule(m)!,'YES',{price:ap,complete:true,priorTouch:'no'})?'Would win at your selected adverse price.':'Requires a larger move than your scenario.'}</span></button>)}</div>
 <p>{markets.error??(!markets.data?'Reading Jupiter listings…':live.length?live.length+' directionally relevant Jupiter contracts. Select one to inspect history and book.':'No matching live contract returned. Simulated alternatives are available.')}</p>
 </>}{market&&<><button onClick={()=>I('')}>Change market</button><h3>{market.title}</h3><p><strong>{side??'No protective side'} · {levels[0]?money(levels[0].ask)+' per contract':'Price unavailable'}</strong></p><p>{fixture?'Simulated market and assumed depth':'Jupiter listing · indicative depth'} · {rule?.kind} · {new Date(Number(market.closeTime)*1000).toUTCString()}</p><details><summary>Resolution and market depth</summary><p>{market.rulesPrimary}</p>{levels.map((l,i)=><p key={i}>{money(l.ask)} × {Number(l.size)/1e6} contracts</p>)}</details>
 <div className="controls"><label>Size by<select value={mode} onChange={ev=>V(ev.target.value)}><option>Coverage</option><option>Budget</option></select></label>{numberField('Spending limit · USD',budget,B)}{mode==='Coverage'&&numberField('Target offset · %',target,T)}</div>
 <label>{mode==='Coverage'?'Target coverage slider':'Budget slider'}<input type="range" disabled={mode==='Budget'&&!sliderMax} min={mode==='Coverage'?1:0.01} step={mode==='Coverage'?1:0.01} max={mode==='Coverage'?100:Math.max(0.01,Math.ceil(sliderMax*100)/100)} value={mode==='Coverage'?target:Math.min(Number(budget),Math.ceil(sliderMax*100)/100)} onChange={ev=>(mode==='Coverage'?T:B)(ev.target.value)}/></label>
 {win&&lose&&plan?<><div className="hedge-bill"><small>Estimated hedge cost, including fees</small><b>{money(win.outlay)}</b><p>Spending limit {money(b)} · Unused budget {money(b!-win.outlay)}</p><p><strong>{reason}</strong></p>
 {capacity&&<p>{fixture?'Simulated capacity':'Visible indicative depth'}: {Number(capacity.contracts)/1e6} contracts · Maximum spend including fees {money(capCost)} · Maximum conditional offset {Number(capBps)/100}% of scenario loss.</p>}
 {b&&b>capCost&&capacity?<p>Your limit exceeds the available depth. Additional spending cannot be executed against these levels.</p>:null}<p>You want to offset {mode==='Coverage'?target:100}% of {money(loss)}. If the prediction wins, the net gain is {money(win.hedge)}, covering {Number(plan.estimatedCoverageBps)/100}%.</p></div>
 <div className="outcomes">{[['Without hedge',win.perp],['If the hedge wins',win.combined],['Stress test · no payout',lose.combined]].map(([label,n])=><div key={String(label)}><small>{String(label)}</small><b>{money(n as bigint)}</b></div>)}</div>
 <p>The no-payout stress test holds the Phoenix loss fixed and assumes the prediction pays zero. The closing-price simulation below applies the contract’s actual resolution rule to the assumed Binance price path.</p><details><summary>Contract quantity and costs</summary><p>{Number(plan.contracts)/1e6} contracts · Premium {money(plan.cost)} · Assumed fees {money(plan.fees)} · Winning payout {money(plan.contracts)}</p></details><p>{plan.warning??(!plan.contracts?'Below the minimum acquisition size.':plan.estimatedCoverageBps<plan.targetBps?(plan.contracts+10000n>levels.reduce((n,l)=>n+l.size/10000n*10000n,0n)?'Available contracts limit the attainable offset. A larger budget cannot add liquidity.':'Your spending limit caps the attainable offset. Increase the budget to explore more coverage.'):'Target attainable under the displayed assumptions.')}</p>
 {numberField('Simulated closing price · USD',exitPrice,C)}{rule?.kind==='touch'&&numberField('Binance window '+(rule.down?'low':'high'),extreme,X)}
 {row?<><p>At this close the prediction {row.won?'wins':'loses'}. Combined P&L from the reference is <strong>{money(row.combined)}</strong>.</p><Chart rows={[{name:'Adverse · win',perp:String(win.perp),combined:String(win.combined)},{name:'Adverse · lose',perp:String(lose.perp),combined:String(lose.combined)},{name:'Selected close',perp:String(row.perp),combined:String(row.combined)}]}/></>:<p>Enter a valid closing price and a compatible window extreme.</p>}
 <p>Binance and Phoenix prices can diverge. Settlement can arrive after liquidation. Fees assume 1% of premium. Actual fills, funding and perp fees can change the result.</p></>:<p role="status">{observed.error||(evidence?.result.quality.reasons.join(' · '))||(!fixture&&!evidence?'Fetching market evidence…':!fresh?'Book is stale. Waiting for refreshed evidence.':'')||'Check adverse scenario, budget, target, contract direction and current book eligibility.'}</p>}</>}
 {review&&!fixture&&result?.suitable&&qty===seed?.qty&&direction===seed?.side&&<><p>Unsigned review refreshes the venue reference and sizes against the contract threshold. Compare the refreshed terms with this simulation.</p><button onClick={()=>review(marketId,budget,mode==='Budget'?'100':target)}>Review with current venue terms</button></>}
 <button onClick={finish}>Return to workspace</button></>}
 <button onClick={reset}>Reset example</button></section>
}
