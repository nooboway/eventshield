'use client'
import {useEffect,useState} from 'react'
import {decimal,exposure,value,size,scenario,type Exposure,type Market} from '../risk/engine'
import {parseRule,protectiveSide,outcome,type Horizon} from '../risk/resolution'
import {protectionEstimate} from '../risk/protection'
import {Chart,usd} from './chart'
import {useRead} from './read'
import type {analysis,SupportedAsset} from '../product/analysis'

type Wire<T>=T extends bigint?string:T extends object?{[K in keyof T]:Wire<T[K]>}:T
type Seed={asset?:SupportedAsset;qty:string;side:string;entry?:string;reference?:string;observed?:boolean}
type Review=(id:string,budget:string,target:string)=>void

const ASSET_CONFIG:Record<SupportedAsset,{exponent:number;defaultQty:string;fallbackPrice:number;verifiedHedges:boolean}>={
 BTC:{exponent:4,defaultQty:'0.1',fallbackPrice:60000,verifiedHedges:true},
 ETH:{exponent:3,defaultQty:'1',fallbackPrice:2500,verifiedHedges:false},
 SOL:{exponent:2,defaultQty:'10',fallbackPrice:120,verifiedHedges:false},
}

const money=(n:bigint|null)=>usd(n===null?null:String(n))
function positive(input:string,places=6){
 if(input.length>20)return null
 try{const v=decimal(input,places);return v>0n?v:null}catch{return null}
}
function numberField(label:string,v:string,set:(s:string)=>void){
 return <label>{label}<input type="number" min="0" step="any" value={v} onChange={e=>set(e.target.value)}/></label>
}

export function Walkthrough({finish,explore,seed,review}:{finish:()=>void;explore?:()=>void;seed?:Seed;review?:Review}){
 const [reset,R]=useState(0)
 return <Explorer key={reset} reset={()=>R(reset+1)} finish={finish} explore={explore} seed={seed} review={review}/>
}

function Explorer({reset,finish,explore,seed,review}:{reset:()=>void;finish:()=>void;explore?:()=>void;seed?:Seed;review?:Review}){
 const [clock,tick]=useState(0)
 useEffect(()=>{const timer=setInterval(()=>tick(n=>n+1),15000);return()=>clearInterval(timer)},[])
 const [asset,setAsset]=useState<SupportedAsset>(seed?.asset??'BTC')
 const cfg=ASSET_CONFIG[asset]
 const ref=useRead<{price:string;at:number}>('view=reference&asset='+asset+'&sample=1&r='+Math.floor(clock/4))
 const [step,S]=useState(0),[direction,D]=useState(seed?.side??'long'),[qty,Q]=useState(seed?.qty??cfg.defaultQty)
 const [move,M]=useState(8)
 const [manual,F]=useState(seed?.reference??''),[entry,E]=useState(seed?.entry??''),[adverse,A]=useState(''),[closing,C]=useState(''),[extreme,X]=useState(''),[leverage,L]=useState('2')
 const [marketId,I]=useState(''),[target,T]=useState('50'),[budget,B]=useState('100'),[mode,V]=useState<'Budget'|'Coverage'>('Coverage'),[anchor,K]=useState(cfg.fallbackPrice),[source,Z]=useState(seed?.observed?'Phoenix position snapshot':'')

 function switchAsset(next:SupportedAsset){
  const nextCfg=ASSET_CONFIG[next]
  setAsset(next);Q(nextCfg.defaultQty);F('');E('');A('');C('');X('');I('');K(nextCfg.fallbackPrice);Z('')
 }

 const reference=manual||ref.data?.price||String(cfg.fallbackPrice),down=direction==='long',suggested=String(Number((Number(reference)*(1+(down?-move:move)/100)).toFixed(6)))
 const adversePrice=adverse||suggested,exitPrice=closing||adversePrice
 const r=positive(reference),e=positive(entry||reference),q=positive(qty,cfg.exponent),ap=positive(adversePrice),exit=positive(exitPrice)
 const p:Exposure|null=r&&e&&q?{asset,reference:r,entry:seed?.observed&&!entry?null:e,lots:q*(down?1n:-1n),exponent:cfg.exponent,liquidation:null}:null
 const loss=p&&ap?-value(p,ap-p.reference):null
 const portfolio=p?exposure(p):null
 // Only fetch live direct Jupiter hedges for BTC (never reuse BTC contracts/history for ETH or SOL!)
 const markets=useRead<(Market&{pricing?:{buyYesPriceUsd?:string;buyNoPriceUsd?:string}})[]>(step&&cfg.verifiedHedges?'view=events&sample=1':'')
 const live=cfg.verifiedHedges?(markets.data??[]).filter(m=>{const rule=m.rulesPrimary&&parseRule(m);const side=p&&rule&&protectiveSide(rule,p);return !!(side&&rule&&ap&&m.status==='open'&&m.result===null&&m.tradable!==false&&Number(m.closeTime)>Date.now()/1000&&outcome(rule,side,{price:ap,complete:true,priorTouch:'no'})===true)}):[]
 const [now]=useState(()=>Math.floor(Date.now()/1000)),end=now+7*86400
 const fixtures=[0.05,0.1].map((distance,i)=>{
  const price=Math.max(1,Math.round(anchor*(1+(down?-distance:distance))))
  return {
   marketId:'sample-'+asset+'-'+i,
   title:asset+' closes '+(down?'at or below ':'at or above ')+'$'+price,
   status:'open',result:null,tradable:true,openTime:String(now),closeTime:String(end),
   // Example terminal contract rule (simulated only; BTC parser used cleanly for sample math)
   rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or '+(down?'below':'above')+' $'+price+'; otherwise it resolves to NO.',
   displayRules:'Simulated example: resolves to YES if '+asset+'/USDT closes at or '+(down?'below':'above')+' $'+price+' at the hypothetical expiry; otherwise resolves to NO.',
  }
 })
 const market=[...fixtures,...live].find(m=>m.marketId===marketId)
 const fixture=marketId.startsWith('sample-')
 const rule=market&&parseRule(market),side=p&&rule&&protectiveSide(rule,p)
 const liveQuery=market&&!fixture&&cfg.verifiedHedges&&side?new URLSearchParams({view:'analysis',id:market.marketId,qty,side:direction,budget:'100',target:'50',days:'1',fee:'1',r:String(Math.floor(clock/2))}).toString():''
 const observed=useRead<Wire<Awaited<ReturnType<typeof analysis>>>>(liveQuery)
 const evidence=observed.data
 const horizon:Horizon={observationStart:now,observationEnd:end,protectStart:now,protectEnd:end,acquired:now,expiry:end,hedgeExit:null,cashAvailable:null,priorTouch:'unknown'}
 const levels=fixture?[{ask:decimal(marketId.endsWith('-0')?'0.25':'0.12'),size:decimal(marketId.endsWith('-0')?'1200':'150')}]:evidence?.levels.map(l=>({ask:BigInt(l.ask),size:BigInt(l.size)}))??[]
 const fee=100n,b=positive(budget),t=mode==='Budget'?10000n:positive(target,2)
 const eligible=(fixture&&Date.now()/1000<end)||!!(cfg.verifiedHedges&&evidence?.result.quality.eligible&&evidence.result.quality.reasons.length===0&&evidence.side===side&&(evidence.market.tradable===true||(evidence.market.tradable===undefined&&evidence.market.marketId.startsWith('POLY-'))))
 const asOf=evidence&&'asOf' in evidence.result.indicative?evidence.result.indicative.asOf:0
 const fresh=fixture||(asOf<=Date.now()/1000&&Date.now()/1000-asOf<=30&&Number(market?.closeTime)>Date.now()/1000&&(!evidence?.history||Math.floor(Date.now()/60000)*60000<=evidence.history.cutoff))
 const result=p&&market&&loss&&loss>0n&&side&&eligible&&fresh&&b&&t&&t<=10000n?protectionEstimate({market:fixture?market:evidence!.market,position:p,side,now:fixture?now:evidence!.result.horizon.acquired,horizon:fixture?horizon:evidence!.result.horizon,book:{kind:'indicative',asOf:fixture?now:asOf,levels},limits:{budget:b,targetBps:t,loss,minOrder:decimal('5'),maxOrder:null,feeBps:fee}}):null
 const plan=result&&'value' in result.indicative?result.indicative.value:null
 const depth=levels.reduce((sum,l)=>sum+l.size/10000n*10000n,0n)
 const limits={budget:depth*2n,loss:depth,targetBps:10000n,minOrder:decimal('5'),maxOrder:null,feeBps:fee}
 const capacity=depth>0n&&loss&&loss>0n&&eligible&&fresh?size(levels,limits):null
 const capCost=capacity?capacity.cost+capacity.fees:0n
 const capNet=capacity?capacity.contracts-capCost:0n
 const fullTarget=capacity&&loss?size(levels,{...limits,loss}):null
 const sliderMax=fullTarget?Number(fullTarget.cost+fullTarget.fees)/1e6:0
 const capBps=loss&&loss>0n?capNet*10000n/loss:0n
 const reason=!plan?'Suitability or price evidence pending':plan.warning?'Venue minimum ($5) would overhedge this scenario':!plan.contracts?'Below $5 venue minimum order':plan.contracts===capacity?.contracts?'Limited by available order-book depth':plan.estimatedCoverageBps<plan.targetBps?'Capped by your budget and contract increments':plan.excessNetPayout>0n?'Target reached to contract precision':'Target offset attainable under displayed assumptions'
 const observation=rule?.kind==='touch'?positive(extreme):exit
 const pathValid=rule?.kind!=='touch'||(observation&&exit&&(rule.down?observation<=exit:observation>=exit))
 const row=p&&plan&&rule&&side&&exit&&pathValid?scenario(p,exit,plan,outcome(rule,side,{price:observation,complete:true,priorTouch:fixture?'unknown':evidence!.result.horizon.priorTouch}),'Aligned Phoenix and Binance scenario'):null
 const win=p&&plan&&ap?scenario(p,ap,plan,true,'Conditional win'):null,lose=p&&plan&&ap?scenario(p,ap,plan,false,'Conditional loss'):null
 const bank=positive(leverage)
 const pct=r&&ap?Number((ap-r)*(down?-10000n:10000n)/r)/100:0
 function selectMove(n:number){M(n);A('');C('')}
 const adverseHint=!ap?'Enter a positive '+asset+' price.':down?'For a long, enter a price below the current reference.':'For a short, enter a price above the current reference.'

 const stageNumber=!step?1:!market?3:4
 const stageLabel=!step?'Step 1–2 of 5 · Choose your trade & risk':!market?'Step 3 of 5 · Explore protection':'Step 4–5 of 5 · Customize & compare outcomes'

 return <section className="guide explorer">
  <small>Wallet-free guided analysis · {stageLabel}</small>
  <div className="status-row">
   <span className={seed?.observed?'status-chip live':'status-chip sim'}>{seed?.observed?'Observed wallet position':'Simulated position'}</span>
   <span className={ref.data&&!manual?'status-chip live':'status-chip sim'}>{manual?'Custom reference price':ref.data?'Live Phoenix '+asset+' price':'Simulated fallback price'}</span>
   <span className="status-chip warn">No wallet required · Execution disabled</span>
  </div>
  <h2>{stageNumber===1?'Define the trade you want to protect':stageNumber===3?'Choose an event that could offset your loss':'Customize protection & compare outcomes'}</h2>
  {stageNumber===1&&<p className="wallet-note">A perpetual trade gains or loses dollar-for-dollar as {asset} moves. Below, pick a sample size and see how much you could lose if the price moves against you.</p>}
  {stageNumber===3&&<p className="wallet-note">A prediction contract costs less than $1 upfront and pays $1 per winning contract if its stated rule is met. Some rules use a price touch; others use only the closing price. Compare live verified BTC contracts against simulated practice examples below.</p>}
  <div className="trade-banner">
   <div><small>Your {asset} {direction}</small><b>{portfolio?money(portfolio.notional):'-'} exposure</b><span>{qty} {asset} · Entry {money(p?.entry??null)} · Reference {money(r)}</span></div>
   <div><small>If {asset} {down?'falls':'rises'} to {money(ap)}</small><b>{loss&&loss>0n?money(loss)+' modeled loss':adverseHint}</b></div>
  </div>
  {step>0&&<button type="button" className="secondary" onClick={()=>{S(0);I('')}}>← Edit trade and risk</button>}

  {!step&&<>
   <div className="controls">
    <label>Asset
     <select aria-label="Asset" value={asset} disabled={Boolean(seed?.observed)} onChange={ev=>switchAsset(ev.target.value as SupportedAsset)}>
      <option value="BTC">BTC · Live Phoenix + Verified Jupiter hedges</option>
      <option value="ETH">ETH · Live Phoenix risk simulation</option>
      <option value="SOL">SOL · Live Phoenix risk simulation</option>
     </select>
    </label>
    <label>Direction<select value={direction} onChange={ev=>{D(ev.target.value);I('');A('');C('')}}><option value="long">Long (loses if price falls)</option><option value="short">Short (loses if price rises)</option></select></label>
    {numberField('Position size · '+asset,qty,Q)}
   </div>
   {!cfg.verifiedHedges&&<p className="warning"><strong>{asset} risk simulation mode:</strong> Live Phoenix {asset} prices are used for exposure and loss modeling. Verified direct Jupiter prediction hedges are currently available for BTC only; {asset} uses clearly labeled simulated hedge examples.</p>}
   <details><summary>Entry, reference price &amp; margin assumptions</summary>
    <div className="controls">{numberField('Entry price · USD',entry||(seed?.observed?'':reference),E)}{numberField('Current reference · USD',reference,v=>{F(v);Z('')})}{numberField('Assumed leverage · ×',leverage,L)}</div>
    <p>Assumed initial margin {portfolio&&bank?money(portfolio.notional*1000000n/bank):'unknown'}. Perpetual losses can exceed margin; liquidation depends on your actual account collateral and maintenance requirements.</p>
    <p>{manual?(source||'User-supplied reference'):ref.data?'Phoenix '+asset+' midpoint · observed '+new Date(ref.data.at).toLocaleString():ref.error?'Phoenix price unavailable · $'+cfg.fallbackPrice+' simulation fallback':'Reading live Phoenix '+asset+' price…'}</p>
   </details>
   <fieldset><legend>Step 2 · What if {asset} moves against you?</legend>
    <p>Choose an adverse price scenario relative to the current reference ({money(r)}).</p>
    <label>Adverse move · % {down?'down':'up'}<input type="range" min="0.25" max={Math.max(25,pct)} step="0.25" value={Math.max(0.25,pct)} onChange={ev=>selectMove(Number(ev.target.value))}/></label>
    <div className="presets">{[2,5,8,10,20].map(n=><button type="button" key={n} aria-pressed={pct===n} onClick={()=>selectMove(n)}>{down?'−':'+'}{n}%</button>)}</div>
    {numberField('Adverse '+asset+' price · USD',adversePrice,A)}
   </fieldset>
   <button type="button" className="primary" disabled={!loss||loss<=0n} onClick={()=>{K(Number(reference));Z(manual?source:ref.data?'Phoenix '+asset+' midpoint frozen at '+new Date(ref.data.at).toLocaleString():'Simulation fallback');F(reference);if(!seed?.observed)E(entry||reference);S(1)}}>Step 3: Explore protection →</button>
  </>}

  {step>0&&!market&&<>
   {cfg.verifiedHedges&&live.length>0&&<details open><summary>Verified direct BTC Jupiter markets ({live.length})</summary><p>These live contracts match an aligned Binance BTC/USDT move to {money(ap)}. Select one to inspect full historical eligibility and current order-book depth.</p>{live.map(m=>{
    const r2=parseRule(m)!,s2=protectiveSide(r2,p!)!,quote=s2==='YES'?m.pricing?.buyYesPriceUsd:m.pricing?.buyNoPriceUsd
    return <article key={m.marketId}><button type="button" onClick={()=>I(m.marketId)}>{m.title} · {s2}</button><p>{r2.kind==='touch'?'Touch market':'At expiry'} · Threshold {money(r2.threshold)} · Ends {new Date(Number(m.closeTime)*1000).toUTCString()} · Listed buy price {quote&&/^\d+$/.test(quote)?money(BigInt(quote)):'unavailable'}</p></article>
   })}</details>}
   {!cfg.verifiedHedges&&<p className="warning">Verified direct Jupiter hedges are currently BTC-only. Below are simulated {asset} event contracts to help you explore conditional hedge math without claiming live {asset} market eligibility.</p>}
   <h3>Try a simulated {asset} contract</h3>
   <div className="hedge-options">{fixtures.map((m,i)=><button type="button" key={m.marketId} onClick={()=>I(m.marketId)}><small>Simulated example · terminal price</small><b>{m.title}</b><span>YES costs {i?'$0.12':'$0.25'} per contract ({i?'150':'1,200'} assumed contracts available). Pays $1 if {asset} closes at/beyond threshold on {new Date(end*1000).toUTCString()}.</span><span>{ap&&outcome(parseRule(m)!,'YES',{price:ap,complete:true,priorTouch:'no'})?'Would pay out at your selected adverse price.':'Requires a larger move than your current scenario.'}</span></button>)}</div>
   {cfg.verifiedHedges&&<p>{markets.error??(!markets.data?'Reading live Jupiter listings…':live.length?live.length+' directionally aligned BTC contracts found.':'No matching live BTC contract returned. Simulated examples are available above.')}</p>}
  </>}

  {step>0&&market&&<>
   <button type="button" className="secondary" onClick={()=>I('')}>← Change market</button>
   <h3>{market.title}</h3>
   <div className="status-row">
    <span className={fixture?'status-chip sim':'status-chip live'}>{fixture?'Simulated contract & depth':'Live Jupiter listing · Indicative book'}</span>
    <span className="status-chip warn">Indicative estimate · Not a confirmed fill</span>
   </div>
   <p><strong>{side??'No protective side'} · {levels[0]?money(levels[0].ask)+' per contract':'Price unavailable'}</strong></p>
   <p>{fixture?'Simulated practice example (no real order book)':'Live Jupiter listing · indicative depth'} · {rule?.kind} · Ends {new Date(Number(market.closeTime)*1000).toUTCString()}</p>
   <details><summary>Resolution rules &amp; order-book depth</summary><p>{'displayRules' in market?market.displayRules:market.rulesPrimary}</p>{levels.map((l,i)=><p key={i}>{money(l.ask)} × {Number(l.size)/1e6} contracts</p>)}</details>

   <div className="sizing-modes" role="radiogroup" aria-label="How would you like to size your protection?">
    <button type="button" className={mode==='Budget'?'sizing-card active':'sizing-card'} aria-pressed={mode==='Budget'} onClick={()=>V('Budget')}>
     <strong>I have a protection budget.</strong>
     <span>How much am I willing to spend on a possible hedge?</span>
    </button>
    <button type="button" className={mode==='Coverage'?'sizing-card active':'sizing-card'} aria-pressed={mode==='Coverage'} onClick={()=>V('Coverage')}>
     <strong>I want to cover part of my potential loss.</strong>
     <span>What percentage of my modeled adverse-scenario loss should the prediction payout offset?</span>
    </button>
   </div>
   <p className="wallet-note">These are two ways to size the exact same candidate hedge.</p>

   <div className="controls">
    {numberField(mode==='Budget'?'Protection budget · USD':'Maximum budget cap · USD',budget,B)}
    {mode==='Coverage'&&numberField('Desired loss offset · %',target,T)}
   </div>
   <label>{mode==='Coverage'?'Desired loss offset slider (%)':'Protection budget slider ($)'}
    <input type="range" disabled={mode==='Budget'&&!sliderMax} min={mode==='Coverage'?1:0.01} step={mode==='Coverage'?1:0.01} max={mode==='Coverage'?100:Math.max(0.01,Math.ceil(sliderMax*100)/100)} value={mode==='Coverage'?target:Math.min(Number(budget),Math.ceil(sliderMax*100)/100)} onChange={ev=>(mode==='Coverage'?T:B)(ev.target.value)}/>
   </label>

   {win&&lose&&plan?<>
    <div className="hedge-bill">
     <small>Estimated hedge acquisition cost (including assumed 1% fee)</small>
     <b>{money(win.outlay)}</b>
     <div className="compare-pair">
      <div><small>Requested protection</small><strong>{mode==='Coverage'?target+'% of '+money(loss):'Up to '+money(b)+' budget'}</strong></div>
      <div><small>Actual attainable protection</small><strong>{Number(plan.estimatedCoverageBps)/100}% ({money(win.hedge)} net offset)</strong></div>
     </div>
     <p>Budget cap {money(b)} · Unused budget {money(b!-win.outlay)} · Minimum order $5</p>
     <p><strong>{reason}</strong></p>
     {capacity&&<p>{fixture?'Simulated depth':'Visible indicative depth'}: {Number(capacity.contracts)/1e6} contracts · Max spend {money(capCost)} · Max attainable offset {Number(capBps)/100}% of scenario loss.</p>}
     {b&&b>capCost&&capacity?<p>Your budget exceeds visible depth. Additional spending cannot be filled against these levels.</p>:null}
    </div>

    <div className="outcomes">
     <div><small>Unprotected scenario loss</small><b>{money(win.perp)}</b></div>
     <div><small>If prediction wins (remaining loss)</small><b>{money(win.combined)}</b></div>
     <div><small>If prediction does not pay</small><b>{money(lose.combined)}</b></div>
    </div>
    <p>Conditional payout if prediction wins: {money(plan.contracts)} gross ({money(win.hedge)} net after {money(win.outlay)} cost). If the prediction does not pay, you keep your perp loss plus the {money(win.outlay)} hedge cost.</p>

    <details><summary>Contract quantity, fees &amp; settlement limitations</summary>
     <p>{Number(plan.contracts)/1e6} contracts · Premium {money(plan.cost)} · Assumed fees {money(plan.fees)} · Gross winning payout {money(plan.contracts)}</p>
     <p>Prediction contracts do not guarantee reimbursement and cannot prevent Phoenix perpetual liquidation. Event settlement may arrive after a margin call or liquidation.</p>
    </details>

    {plan.warning&&<p className="warning">{plan.warning}</p>}
    {numberField('Test another closing price · USD',exitPrice,C)}{rule?.kind==='touch'&&numberField('Binance window '+(rule.down?'low':'high'),extreme,X)}
    {row?<><p>At this close the prediction {row.won?'wins':'does not pay'}. Combined P&amp;L from reference is <strong>{money(row.combined)}</strong>.</p><Chart rows={[{name:'Adverse · win',perp:String(win.perp),combined:String(win.combined)},{name:'Adverse · no payout',perp:String(lose.perp),combined:String(lose.combined)},{name:'Selected close',perp:String(row.perp),combined:String(row.combined)}]}/></>:<p>Enter a valid closing price and a compatible window extreme.</p>}
   </>:<p role="status">{observed.error||(evidence?.result.quality.reasons.join(' · '))||(!fixture&&!evidence?'Fetching market evidence…':!fresh?'Book is stale. Waiting for refreshed evidence.':'')||'Check adverse scenario, budget, target, contract direction and current book eligibility.'}</p>}

   {review&&!fixture&&cfg.verifiedHedges&&result?.suitable&&qty===seed?.qty&&direction===seed?.side&&<><p>Unsigned review refreshes the venue reference and sizes against the contract threshold.</p><button type="button" className="primary" onClick={()=>review(marketId,budget,mode==='Budget'?'100':target)}>Review with current venue terms</button></>}
   {explore&&<button type="button" className="primary" onClick={explore}>Explore live BTC markets →</button>}
   <button type="button" className="secondary" onClick={finish}>Open Portfolio workspace</button>
  </>}
  <button type="button" className="secondary" onClick={reset}>Reset example</button>
 </section>
}
