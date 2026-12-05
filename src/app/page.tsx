'use client'
import {useCallback,useEffect,useState} from 'react'
import dynamic from 'next/dynamic'
const Wallet=dynamic(()=>import('./wallet'),{ssr:false})
import {Walkthrough} from './walkthrough'
import {Prepare} from './prepare'
import {CollateralReview} from './collateral'
import {WalletReceipts} from './receipts'
import {Recovery} from './recovery'
import {Chart,usd,type Row} from './chart'
import sample from './sample.json'
import {Button} from '../components/ui/button'
import {decimal,exposure} from '../risk/engine'
import type {analysis} from '../product/analysis'
import type {portfolio} from '../risk/portfolio'
import type {EventMarket} from '../domain/types'
type Wire<T>=T extends bigint?string:T extends object?{[K in keyof T]:Wire<T[K]>}:T
type Analysis=Wire<Awaited<ReturnType<typeof analysis>>>
const tabs=['Start','Sample','Portfolio','Discover','Protection','Activity'] as const
const icons=['⌂','▷','▦','⌕','◇','≋']
function useRead<T>(query:string){
 const [state,set]=useState<{key:string;data?:T;error?:string}>({key:''})
 const price=query.startsWith('view=reference&')
 useEffect(()=>{
  if(!query)return
  let current=true
  const ctrl=new AbortController()
  const fail=(error:string)=>{if(current)set(prev=>({key:query,data:price?prev.data:undefined,error}))}
  const timer=setTimeout(()=>{fail('Request timed out. Tap Refresh to retry.');current=false;ctrl.abort()},20000)
  fetch('/api/workspace?'+query,{signal:ctrl.signal,cache:'no-store'}).then(async r=>{
   if(!r.ok){const body=await r.json().catch(()=>null);throw Error(body?.error??'Market data service returned HTTP '+r.status)}
   const data=await r.json()
   if(price&&(!Number.isFinite(Number(data?.price))||Number(data.price)<=0||!Number.isFinite(data.at)))throw Error('BTC price unavailable from the venue.')
   if(current)set({key:query,data})
  }).catch(e=>fail(e instanceof Error?e.message:'Request failed. Tap Refresh.')).finally(()=>clearTimeout(timer))
  return ()=>{current=false;clearTimeout(timer);ctrl.abort()}
 },[query,price])
 if(state.key===query)return {...state,stale:!!state.data&&!!state.error}
 return {key:query,data:price?state.data:undefined,error:undefined,stale:price&&!!state.data}
}
export default function Page(){
 const [tab,T]=useState<typeof tabs[number]>('Start'),[owner,O]=useState(''),[mode,V]=useState('Simulate'),[side,S]=useState('long'),[qty,Q]=useState('0.1'),[budget,B]=useState('250'),[target,G]=useState('100'),[days,D]=useState('1'),[fee,F]=useState('1'),[id,I]=useState(''),[filter,K]=useState(''),[authority,A]=useState(''),[inspection,J]=useState(''),[workflow,W]=useState('Protect Existing Position'),[refresh,R]=useState(0)
 const accountChanged=useCallback((address:string)=>{O(address);P('');V(address?'My wallet':'Simulate')},[])
 const research=tab!=='Start'&&tab!=='Sample'
 const person=mode==='Inspect trader'?inspection:mode==='My wallet'?owner:''
 const ref=useRead<{price:string;at:number}>(research?'view=reference&refresh='+refresh:'')
 const markets=useRead<EventMarket[]>(research?'view=events&refresh='+refresh:'')
 const trader=useRead<{accounts:Wire<ReturnType<typeof portfolio>>;slot:number}>(person?'view=trader&owner='+encodeURIComponent(person)+'&r='+refresh:'')
 const positions=useRead<{data:Record<string,unknown>[]}>(owner?'view=positions&owner='+encodeURIComponent(owner)+'&r='+refresh:'')
 useEffect(()=>{const timer=setInterval(()=>R(r=>r+1),60000);return()=>clearInterval(timer)},[owner])
 const [leverage,L]=useState('2'),[sort,Y]=useState('Venue order')
 const [positionKey,P]=useState('')
 const balances=useRead<{sol:number;usdc:string}>(owner&&tab==='Portfolio'?'view=balances&owner='+owner+'&r='+refresh:'')
 useEffect(()=>{
   const choices=trader.data?.accounts.flatMap(a=>a.positions.filter(p=>p.source.symbol==='BTC').map(p=>a.index+'-'+p.source.symbol))
   if(choices?.length===1&&!positionKey)P(choices[0])
 },[trader.data,positionKey])
 const actual=trader.data?.accounts.flatMap(a=>a.positions.map(p=>({key:a.index+'-'+p.source.symbol,p}))).find(x=>x.key===positionKey)?.p
 const quantity=mode==='Simulate'?qty:actual?.normalized?.units.replace('-','')??''
 const direction=mode==='Simulate'?side:actual?.normalized?.lots.startsWith('-')?'short':'long'
 const usable=mode==='Simulate'||actual?.source.symbol==='BTC'
 const events=(markets.data??[]).filter(m=>m.title.includes(direction==='long'?'↓':'↑') && m.rulesPrimary?.includes('BTC/USDT'))
 if(sort==='Soonest expiry')events.sort((a,b)=>Number(a.closeTime)-Number(b.closeTime))
 const current=events.find(m=>m.marketId===id)??events.find(m=>m.status==='open'&&m.tradable!==false)
 const query=current&&usable&&quantity?new URLSearchParams({view:'analysis',id:current.marketId,qty:quantity,side:direction,budget,target,days,fee,r:String(refresh)}).toString():''
 const estimate=useRead<Analysis>(query),a=estimate.data
 const plan=a?.plan
 let notional:string|null=null
 try{if(ref.data&&quantity)notional=String(exposure({asset:'BTC',lots:decimal(quantity,4),exponent:4,entry:null,reference:decimal(ref.data.price),liquidation:null}).notional)}catch{}
 const nav=(v:typeof tab)=>{T(v);location.hash=v.toLowerCase()}
 useEffect(()=>{const sync=()=>{const t=tabs.find(x=>x.toLowerCase()===location.hash.slice(1));T(t??'Start')};sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[])
 const label=mode==='Simulate'?'Simulated exposure':mode==='Inspect trader'?'Read-only inspection':'Connected wallet'
 const status=a?.result.suitable?'Suitable (Indicative)':plan?.excessive?'Overhedged · venue minimum':a?.history?.state==='prior_touch_verified'?'Unsuitable · qualifying touch already occurred':a?.history&&String(a.history.state).includes('unknown')?'Conditional analysis · observation history unknown':a&&!a.result.quality.eligible?'Unsuitable under these conditions':a?'Conditional analysis only':estimate.error??'Awaiting market data'
 function field(name:string,v:string,set:(v:string)=>void){return <label>{name}<input type="number" min="0" step="any" value={v} onChange={e=>set(e.target.value)}/></label>}
 const chart=(rows:Row[])=> <Chart rows={rows}/>
 return <><header><a className="brand" href="#start"><img src="/wallet-icon.svg" alt=""/>EventShield</a><span className="headerline">Solana workspace</span><Wallet onAccount={accountChanged}/></header>
 <div className="shell"><aside><nav aria-label="Workspace">{tabs.map((t,i)=><button aria-current={t===tab?'page':undefined} onClick={()=>nav(t)} key={t}><b>{icons[i]}</b>{t}</button>)}</nav><small>Solana · Mainnet data</small></aside>
 <main><div className="title"><div><h1>{tab==='Start'?'EventShield':tab==='Sample'?'Sample protection strategy':tab==='Portfolio'?'Your trade':tab==='Discover'?'Event discovery':tab==='Protection'?'Protection builder':'Activity & monitoring'}</h1></div><button className="secondary" onClick={()=>R(refresh+1)}>↻ Refresh</button></div>
 {tab==='Start'&&<section className="entry"><small>Trading preview · Execution disabled</small><h2>Stay in your trade. Hedge against the event, not your conviction.</h2><p>Keep your Phoenix perpetuals position and explore whether a Jupiter prediction contract could offset part of a loss.</p><div className="controls"><button onClick={()=>nav('Sample')}>Try a sample protection strategy</button><button onClick={()=>{W('Protect Existing Position');V('My wallet');nav('Portfolio')}}>Protect my existing trade</button><button onClick={()=>{W('Open Protected Position');V('Simulate');nav('Portfolio')}}>Open a protected trade</button></div><p>Try the sample without a wallet or funds.</p></section>}
 {tab==='Sample'&&<Walkthrough finish={()=>nav('Start')}/>}
 {tab==='Portfolio'&&<><div className="mode">{(owner?['My wallet','Simulate','Inspect trader']:['Simulate','My wallet','Inspect trader']).map(m=><button aria-pressed={m===mode} onClick={()=>{V(m);P('')}} key={m}>{m}</button>)}</div>
 {mode==='My wallet'&&owner&&<section><h2>Your wallet</h2><p>{owner.slice(0,4)}…{owner.slice(-4)} · {balances.data?balances.data.sol/1e9+' SOL · '+usd(balances.data.usdc)+' USDC':balances.error??'Reading balances…'}</p><p>{positions.data?positions.data.data.length+' prediction positions':positions.error??'Reading Jupiter positions…'} · Matching holdings requires verified execution receipts.</p><button onClick={()=>nav('Activity')}>Review positions and receipts</button></section>}
 {mode==='Inspect trader'&&<section><h2>Inspect public trader</h2><label>Public authority<input value={authority} onChange={e=>A(e.target.value)}/></label><Button onClick={()=>J(authority)}>Inspect</Button> <button onClick={()=>{const addr='BJsbrDPdpxvzP35TYJ7gmrcumqxVSqwDeEb4Gg3aV4Ax';A(addr);J(addr)}}>Use public example</button></section>}
 {mode!=='Simulate'&&<section><h2>{label}</h2>{!person?<p>{mode==='My wallet'?'Connect a wallet to view its positions.':'Enter a public trader authority.'}</p>:trader.error?<p>{trader.error}</p>:!trader.data?<p>Loading trader state…</p>:<><p>Verified at slot {trader.data.slot}</p>{!trader.data.accounts.some(a=>a.positions.length)&&<p>Your wallet is connected. Registration creates a Phoenix trader account. Depositing collateral funds it. A trade creates a position. No open perpetuals positions were returned. <button onClick={()=>nav('Sample')}>Explore the sample</button></p>}{!trader.data.accounts.some(a=>a.positions.length)&&mode==='My wallet'&&<><CollateralReview owner={owner}/><button onClick={()=>{V('Simulate');W('Open Protected Position')}}>Plan a new protected position</button></>}{trader.data.accounts.map(acc=><details key={acc.index} open={acc.index===0}><summary>Subaccount {acc.index} · {acc.positions.length} positions</summary><p>Equity {acc.equity?.ui??'unavailable'} · Withdrawable {acc.withdrawable?.ui??'unavailable'}</p>{acc.positions.map(row=><button key={row.source.symbol} onClick={()=>{P(acc.index+'-'+row.source.symbol);nav('Protection')}}>{row.source.symbol} · {row.normalized?.units??row.source.basePositionLots+' lots'} · PnL {usd(row.normalized?.unrealized)}</button>)}</details>)}</>}</section>}
 <article className="hero"><div><span className="pill">{label}</span><p>{mode==='Simulate'?'Simulated position value':'Selected position value'}</p><strong>{mode==='Simulate'&&!ref.data?(ref.error?'Price unavailable':'Loading price…'):mode!=='Simulate'&&!actual?'Select a position':usd(mode==='Simulate'?notional:actual?.normalized?.notional)}</strong><p>{mode==='Simulate'&&ref.stale?'Last known price · ':''}{quantity||'—'} {actual&&mode!=='Simulate'?actual.source.symbol:'BTC'} · {direction.toUpperCase()}</p></div><div className="orbit" aria-hidden="true">◇</div></article>
 {mode==='Simulate'&&<section><h2>Configure exposure</h2><div className="controls"><label>Position<select value={side} onChange={e=>S(e.target.value)}><option value="long">BTC long</option><option value="short">BTC short</option></select></label>{field('Quantity · BTC',qty,Q)}{field('Assumed leverage · ×',leverage,L)}<label>Example<select value={qty} onChange={e=>Q(e.target.value)}><option value="0.1">0.1 BTC</option><option value="0.001">0.001 BTC</option>{!['0.1','0.001'].includes(qty)&&<option>{qty}</option>}</select></label></div><p>Leverage is a simulation assumption. Liquidation price unavailable.</p><p>BTC reference ask · {ref.data?'$'+ref.data.price:ref.error??'Loading…'}{ref.data&&(' · '+(ref.stale||Date.now()-ref.data.at>90000?'Last known':'Updated')+' '+new Date(ref.data.at).toLocaleTimeString())}{ref.data&&ref.error&&' · '+ref.error}</p></section>}
 {actual&&mode!=='Simulate'&&<button onClick={()=>nav('Protection')}>Find protection for this position</button>}<div className="pair"><section><h2>Event exposure</h2><p>{current?.title??markets.error??'Discover matching price thresholds'} · {direction==='long'?'Downside':'Upside'}</p><Button onClick={()=>nav('Discover')}>Explore events →</Button></section><section><h2>Protection horizon</h2><p>{days} day horizon · ${budget} hypothetical budget</p><Button variant="outline" onClick={()=>nav('Protection')}>Build protection →</Button></section></div>
 <section><h2>{a?.cases.length?'Scenario comparison':'Historical scenario example'}</h2><p>{a?.cases.length?label:'Day 2 evidence · simulated 0.001 BTC long · $55K touch'}</p>{chart(a?.cases.length?a.cases:sample)}</section></>}
 {tab==='Discover'&&<section><h2>{direction==='long'?'Downside':'Upside'} events</h2><label>Sort markets<select value={sort} onChange={e=>Y(e.target.value)}><option>Venue order</option><option>Soonest expiry</option></select></label><label>Filter by title or market ID<input value={filter} onChange={e=>K(e.target.value)}/></label>{markets.error&&<p role="alert">{markets.error}</p>}{!markets.data&&!markets.error&&<p>Loading Jupiter events…</p>}{markets.data&&!events.some(m=>(m.title+m.marketId).toLowerCase().includes(filter.toLowerCase()))&&<p>No matching event was found. Adjust the filter or return to the sample.</p>}{events.filter(m=>(m.title+m.marketId).toLowerCase().includes(filter.toLowerCase())).map(m=><details key={m.marketId}><summary>{m.title} <small>{m.marketId} · {m.status}</small></summary><p>{m.rulesPrimary}</p><Button disabled={m.status!=='open'||m.tradable===false} onClick={()=>{I(m.marketId);nav('Protection')}}>Assess contract →</Button></details>)}</section>}
 {tab==='Protection'&&<><section><h2>{label} · {quantity||'—'} BTC {direction}</h2><div className="controls">{field('Budget · USD',budget,B)}{field('Target coverage · %',target,G)}{field('Protection · days',days,D)}{field('Assumed fee · %',fee,F)}</div><label>Event contract<select value={current?.marketId??''} onChange={e=>I(e.target.value)}>{events.map(m=><option key={m.marketId} value={m.marketId}>{m.title} · {m.marketId}</option>)}</select></label></section>
 <section><h2>{status}</h2><p>Market data {a?new Date(a.ref.at).toLocaleString():'unavailable'} · {a?.side??'—'} · indicative book</p><p>{a?.history?.state??'History unavailable'} · {a?.history?.reason}</p><p>{a?.result.quality.reasons.join(' · ')}</p>{!a?.result.suitable&&<button onClick={()=>nav('Discover')}>Explore other events</button>}{plan&&<><div className="controls"><div>Acquisition<strong>{usd(plan.cost)}</strong></div><div>Conditional coverage<strong>{Number(plan.estimatedCoverageBps)/100}%</strong></div><div>Net payout<strong>{usd(a?.netWinning)}</strong></div></div><p>Contracts {Number(plan.contracts)/1e6} · Gross winning payout {usd(plan.contracts)} · Loss at threshold {usd(a?.loss)} · Assumed fees {usd(plan.fees)} · excess payout {usd(plan.excessNetPayout)} · minimum order $5</p>{plan.warning&&<p className="warning">{plan.warning}</p>}{plan.highPremium&&<p className="warning">High premium exceeds 50¢ per contract.</p>}</>}
 {a&&<details><summary>Resolution and basis risks</summary><p>{a.market.rulesPrimary}</p><p>Buy-side depth {a.levels.map(l=>usd(l.ask)+' × '+Number(l.size)/1e6).join(' · ')}</p><p>Expiry {new Date(Number(a.market.closeTime)*1000).toLocaleString()} · Observation history verified through {a.history?new Date(a.history.cutoff).toLocaleString():'unavailable'}</p><p>{a.result.quality.basis.reference} · Settlement time unavailable.</p></details>}</section>
 {a?.cases.length? <section><h2>Conditional payoff</h2>{chart(a.cases)}<table><thead><tr><th>Scenario</th><th>Perp</th><th>Combined</th></tr></thead><tbody>{a.cases.map(r=><tr key={r.name}><td>{r.name}</td><td>{usd(r.perp)}</td><td>{usd(r.combined)}</td></tr>)}</tbody></table></section>:null}
 <section><h2>Execution review</h2><select aria-label="Execution workflow" value={workflow} onChange={e=>W(e.target.value)}><option>Protect Existing Position</option><option>Open Protected Position</option></select><p>{workflow==='Open Protected Position'?'First inspect the hedge purchase. A keeper must fill the order. Recalculate the perp size using actual contracts and spending, then review the separate Phoenix leg. Until both legs reconcile, the strategy is incomplete.':'Verify wallet ownership, current exposure and a fresh executable quote.'}</p><p className="warning">Execution checks pending. Simulated exposure has no underlying wallet position. The liquidation boundary is unknown. Event payouts cannot fund immediate Phoenix margin.</p>{owner&&mode==='Simulate'&&workflow==='Open Protected Position'&&a?.result.suitable&&<Prepare key={[owner,quantity,direction,current?.marketId,budget,target,days,fee,refresh].join('|')} label="Inspect unsigned first leg" payload={{owner,mode,action:'open-hedge',id:a.market.marketId,qty:quantity,side:direction,budget,target,days,fee}}/>}{owner&&mode==='My wallet'&&workflow==='Protect Existing Position'&&actual&&a?.result.suitable&&<Prepare key={[owner,positionKey,actual.source.basePositionLots,id,budget,target,days,fee,refresh].join('|')} label="Prepare unsigned hedge" payload={{owner,mode,action:'buy',subaccount:Number(positionKey.split('-')[0]),expectedLots:actual.source.basePositionLots,id:a.market.marketId,budget,target,days,fee}}/>}<button disabled>Preview only · Submission disabled</button></section></>}
 {tab==='Activity'&&<section><h2>Wallet positions</h2><p>{owner?positions.error??(positions.data?positions.data.data.length+' prediction positions':'Refreshing venue positions…'):'Connect a wallet to read current venue positions.'}</p>{positions.data?.data.map((v,i)=><details key={i}><summary>{String(v.marketId??'Event position')}</summary><p>Position {String((v.pubkey??v.positionPubkey)??'unavailable')} · Value {usd(v.valueUsd as string)} · Claimable {String(v.claimable??'unknown')}</p><Prepare key={owner+String((v.pubkey??v.positionPubkey))} label="Inspect unsigned sale" payload={{owner,position:(v.pubkey??v.positionPubkey),action:'sell'}}/>{v.claimable===true&&<Prepare label="Inspect unsigned claim" payload={{owner,position:(v.pubkey??v.positionPubkey),action:'claim'}}/>}</details>)}<p>Order confirmation and actual acquired exposure are tracked separately. Check saved receipts below for confirmed fills and incomplete legs.</p>{owner&&<><WalletReceipts owner={owner}/><CollateralReview key={owner} owner={owner}/></>}<Recovery/></section>}
 <footer>EventShield <span>Non-custodial · Read-only workspace</span></footer></main></div></>
}
