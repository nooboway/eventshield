'use client'
import {useState} from 'react'
import {decimal,value,scenario,type Exposure} from '../risk/engine'
import {parseRule,protectiveSide,outcome} from '../risk/resolution'
import {protectionEstimate} from '../risk/protection'
import {usd,Chart} from './chart'

export function Walkthrough({finish}:{finish:()=>void}){
 const [step,setStep]=useState(0),[direction,side]=useState('long'),[quantity,size]=useState('0.1'),[distance,risk]=useState('5000'),[budget,spend]=useState('100'),[path,choose]=useState('At threshold')
 const down=direction==='long', move=decimal(distance)*(down?-1n:1n)
 const position:Exposure={asset:'BTC',lots:decimal(quantity,4)*(down?1n:-1n),exponent:4,reference:decimal('60000'),entry:null,liquidation:null}
 const threshold=position.reference+move,price=String(Number(threshold)/1e6)
 const now=Date.UTC(2026,11,1)/1000,end=now+86400
 const market={marketId:'SAMPLE-BTC',title:'BTC daily close',status:'open',result:null,tradable:true,openTime:String(now),closeTime:String(end),rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or '+(down?'below':'above')+' $'+price+'; otherwise it resolves to NO.'}
 const rule=parseRule(market)!,selected=protectiveSide(rule,position)!
 const loss=-value(position,move)
 const result=protectionEstimate({market,position,side:selected,now,horizon:{observationStart:now,acquired:now,protectStart:now,protectEnd:end,observationEnd:end,expiry:end,hedgeExit:null,cashAvailable:null,priorTouch:'unknown'},book:{kind:'indicative',asOf:now,levels:[{ask:decimal('0.25'),size:decimal('500')}]},limits:{budget:decimal(budget),loss,targetBps:5000n,minOrder:decimal('5'),maxOrder:null,feeBps:100n}})
 const plan='value' in result.indicative?result.indicative.value:null
 const exit=path==='At threshold'?threshold:path==='Deeper loss'?threshold+move:position.reference
 const row=plan?scenario(position,exit,plan,outcome(rule,selected,{price:exit,complete:true,priorTouch:'unknown'}),'Aligned marks at expiry'):null
 const money=(n:bigint)=>usd(String(n))
 const titles=['Choose your trade','Choose the risk','Inspect the event contract','Compare the outcomes']
 return <section className="guide"><small>Wallet-free simulation · Step {step+1} of 4</small><h2>{titles[step]}</h2>
 {step===0&&<><p>Keep a hypothetical Phoenix BTC position open from a $60,000 reference price.</p><label>Position<select value={direction} onChange={e=>side(e.target.value)}><option>long</option><option>short</option></select></label><label>BTC exposure<select value={quantity} onChange={e=>size(e.target.value)}>{['0.001','0.05','0.1','0.25'].map(x=><option key={x}>{x}</option>)}</select></label><p>A {direction} loses value when BTC {down?'falls':'rises'}.</p></>}
 {step===1&&<><label>Adverse move by tomorrow’s close<select value={distance} onChange={e=>risk(e.target.value)}><option value="2500">$2,500</option><option value="5000">$5,000</option></select></label><p>If Phoenix reaches {money(threshold)}, the estimated loss on {quantity} BTC is <strong>{money(loss)}</strong> before funding and trading fees.</p></>}
 {step===2&&<><h3>Buy {selected} on a matching Jupiter-style event</h3><p>{market.rulesPrimary}</p><p>Simulated close on Dec 2, 2026 at 00:00 UTC. An earlier crossing alone earns no payout. This fixture assumes 500 contracts at $0.25 each and a $5 minimum purchase.</p><label>Maximum hedge budget<select value={budget} onChange={e=>spend(e.target.value)}>{['4','25','100','250'].map(x=><option key={x} value={x}>${x}</option>)}</select></label></>}
 {step===3&&plan&&row&&<><h3>{quantity} BTC {direction} · {selected} at {money(threshold)}</h3><p>{result.suitable?"Suitable under these sample assumptions.":"Unsuitable under these sample assumptions."}</p><p>Target offset 50% of the threshold loss. {plan.warning??(plan.contracts===0n?'Budget or depth cannot meet the minimum purchase.':'Estimated conditional offset '+Number(plan.estimatedCoverageBps)/100+'%.')}</p><p>{Number(plan.contracts)/1e6} contracts · Premium {money(plan.cost)} · Assumed fee {money(plan.fees)} · Winning payout {money(plan.contracts)}</p><label>BTC closing scenario<select value={path} onChange={e=>choose(e.target.value)}>{['At threshold','Deeper loss','Recovery before close'].map(x=><option key={x}>{x}</option>)}</select></label><p>At {money(exit)}, the perp alone returns <strong>{money(row.perp)}</strong>. The event contributes <strong>{money(row.hedge!)}</strong> after cost, bringing the combined result to <strong>{money(row.combined!)}</strong>.</p><Chart rows={[{name:path,perp:String(row.perp),combined:String(row.combined)}]}/><p>If BTC recovers before the close, the whole premium and fee can be lost. Binance and Phoenix prices can diverge. Settlement money cannot cover an earlier margin call.</p></>}
 <div className="mode">{step>0&&<button onClick={()=>setStep(step-1)}>Back</button>}<button onClick={()=>step===3?finish():setStep(step+1)}>{['Choose adverse move','Find matching hedge','Compare outcomes','Finish walkthrough'][step]}</button></div></section>
}
