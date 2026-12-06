'use client'
import {useCallback,useEffect,useState} from 'react'
import dynamic from 'next/dynamic'
const Wallet=dynamic(()=>import('./wallet'),{ssr:false})
import {Walkthrough} from './walkthrough'
import {useEventShieldWallet} from './wallet-provider'
import {Prepare} from './prepare'
import {CollateralReview} from './collateral'
import {WalletReceipts} from './receipts'
import {Recovery} from './recovery'
import {Chart,usd,type Row} from './chart'
import sample from './sample.json'
import {Button} from '../components/ui/button'
import {parseRule,protectiveSide} from '../risk/resolution'
import {decimal,exposure} from '../risk/engine'
import type {analysis,SupportedAsset} from '../product/analysis'
import type {portfolio} from '../risk/portfolio'
import type {WalletPortfolioSnapshot} from '../product/wallet-portfolio'
import type {EventMarket} from '../domain/types'
import {useRead} from './read'

type Wire<T>=T extends bigint?string:T extends object?{[K in keyof T]:Wire<T[K]>}:T
type Analysis=Wire<Awaited<ReturnType<typeof analysis>>>
const tabs=['Start','Sample','Portfolio','Discover','Protection','Activity'] as const
const icons=['⌂','▷','▦','⌕','◇','≋']
const ASSET_META:Record<SupportedAsset,{exp:number;defaultQty:string;presets:string[]}>={
 BTC:{exp:4,defaultQty:'0.1',presets:['0.1','0.001']},
 ETH:{exp:3,defaultQty:'1',presets:['1','0.1']},
 SOL:{exp:2,defaultQty:'10',presets:['10','1']},
}

export default function Page(){
 const [tab,T]=useState<typeof tabs[number]>('Start'),[owner,O]=useState(''),[mode,V]=useState('Simulate'),[asset,setAsset]=useState<SupportedAsset>('BTC'),[side,S]=useState('long'),[qty,Q]=useState('0.1'),[budget,B]=useState('250'),[target,G]=useState('100'),[days,D]=useState('1'),[fee,F]=useState('1'),[id,I]=useState(''),[filter,K]=useState(''),[authority,A]=useState(''),[inspection,J]=useState(''),[workflow,W]=useState('Protect Existing Position'),[refresh,R]=useState(0)
 const accountChanged=useCallback((address:string)=>{O(address);P('');if(address&&!['#activity','#protection'].includes(location.hash)){T('Portfolio');location.hash='portfolio'}V(address?'My wallet':'Simulate')},[])
 const {pendingSignActive,cancelPendingSign}=useEventShieldWallet()
 const research=tab!=='Start'&&tab!=='Sample'
 const person=mode==='Inspect trader'?inspection:mode==='My wallet'?owner:''
 const ref=useRead<{price:string;at:number;asset?:SupportedAsset}>(research?'view=reference&asset='+asset+'&refresh='+refresh:'')
 const btcRef=useRead<{price:string;at:number}>(research&&asset!=='BTC'?'view=reference&asset=BTC&refresh='+refresh:'')
 const markets=useRead<EventMarket[]>(research?'view=events&refresh='+refresh:'')
 const trader=useRead<{accounts:Wire<ReturnType<typeof portfolio>>;slot:number}>(person?'view=trader&owner='+encodeURIComponent(person)+'&r='+refresh:'')
 const positions=useRead<{data:Record<string,unknown>[]}>(owner?'view=positions&owner='+encodeURIComponent(owner)+'&r='+refresh:'')
 const balances=useRead<WalletPortfolioSnapshot>(owner?'view=balances&owner='+encodeURIComponent(owner)+'&r='+refresh:'')
 useEffect(()=>{const timer=setInterval(()=>R(r=>r+1),60000);return()=>clearInterval(timer)},[owner])
 const [leverage,L]=useState('2'),[sort,Y]=useState('Venue order')
 const [positionKey,P]=useState('')
 const allPositions=trader.data?.accounts.flatMap(a=>a.positions.map(p=>({key:a.index+'-'+p.source.symbol,p})))??[]
 useEffect(()=>{
  if(mode!=='Simulate'&&!positionKey&&allPositions.length>0){
   const btc=allPositions.find(x=>x.p.source.symbol==='BTC')??allPositions[0]
   if(btc)P(btc.key)
  }
 },[mode,positionKey,allPositions])
 const actual=allPositions.find(x=>x.key===positionKey)?.p
 const activeAsset:SupportedAsset=mode==='Simulate'?asset:(actual?.source.symbol==='ETH'||actual?.source.symbol==='SOL'?actual.source.symbol:'BTC')
 const quantity=mode==='Simulate'?qty:actual?.normalized?.units.replace('-','')??''
 const direction=mode==='Simulate'?side:actual?.normalized?.lots.startsWith('-')?'short':'long'
 const hasWalletPosition=mode!=='Simulate'&&Boolean(actual)
 const usable=activeAsset==='BTC'&&(mode==='Simulate'||actual?.source.symbol==='BTC')

 const priceForBtc=asset==='BTC'?ref.data?.price:btcRef.data?.price
 const allOpenMarkets=(markets.data??[]).filter(m=>m.status==='open'&&m.tradable!==false)
 const events=allOpenMarkets.filter(m=>{
  if(!priceForBtc||!m.rulesPrimary)return false
  const rule=parseRule({marketId:m.marketId,title:m.title,rulesPrimary:m.rulesPrimary,rulesSecondary:m.rulesSecondary??undefined,status:String(m.status),openTime:'',closeTime:String(m.closeTime)})
  return !!(rule&&protectiveSide(rule,{asset:'BTC',lots:direction==='long'?1n:-1n,reference:decimal(priceForBtc),entry:null,liquidation:null,exponent:4}))
 })
 const directIds=new Set(events.map(m=>m.marketId))
 const researchMarkets=allOpenMarkets.filter(m=>!directIds.has(m.marketId))
 if(sort==='Soonest expiry')events.sort((a,b)=>Number(a.closeTime)-Number(b.closeTime))

 const current=events.find(m=>m.marketId===id)??events[0]
 const query=current&&usable&&quantity?new URLSearchParams({view:'analysis',id:current.marketId,qty:quantity,side:direction,budget,target,days,fee,r:String(refresh)}).toString():''
 const estimate=useRead<Analysis>(query),a=estimate.data
 const plan=a?.plan
 let notional:string|null=null
 try{
  if(ref.data&&quantity){
   const exp=ASSET_META[activeAsset].exp
   notional=String(exposure({asset:activeAsset,lots:decimal(quantity,exp),exponent:exp,entry:null,reference:decimal(ref.data.price),liquidation:null}).notional)
  }
 }catch{}
 const nav=(v:typeof tab)=>{T(v);location.hash=v.toLowerCase()}
 useEffect(()=>{const sync=()=>{const t=tabs.find(x=>x.toLowerCase()===location.hash.slice(1));T(t??'Start')};sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[])
 const label=mode==='Simulate'?'Simulated exposure':mode==='Inspect trader'?'Read-only inspection':'Connected wallet'
 const status=!usable?'Risk simulation only · verified direct Jupiter hedges are BTC-only':a?.result.suitable?'Suitable (Indicative)':plan?.excessive?'Overhedged · venue minimum ($5)':a?.history?.state==='prior_touch_verified'?'Unsuitable · qualifying touch already occurred':a?.history&&String(a.history.state).includes('unknown')?'Conditional analysis · observation history unknown':a&&!a.result.quality.eligible?'Unsuitable under these conditions':a?'Conditional analysis only':estimate.error??'Awaiting market data'
 function field(name:string,v:string,set:(v:string)=>void){return <label>{name}<input type="number" min="0" step="any" value={v} onChange={e=>set(e.target.value)}/></label>}
 const chart=(rows:Row[])=> <Chart rows={rows}/>
 const filterText=filter.toLowerCase()
 const filteredDirect=events.filter(m=>(m.title+m.marketId+(m.rulesPrimary??'')).toLowerCase().includes(filterText))
 const filteredResearch=researchMarkets.filter(m=>(m.title+m.marketId+(m.rulesPrimary??'')).toLowerCase().includes(filterText)).slice(0,12)

 return <><header><a className="brand" href="#start"><img src="/wallet-icon.svg" alt=""/>EventShield</a><span className="headerline">Solana workspace</span><Wallet onAccount={accountChanged}/></header>
 <div className="shell"><aside><nav aria-label="Workspace">{tabs.map((t,i)=><button aria-current={t===tab?'page':undefined} onClick={()=>nav(t)} key={t}><b>{icons[i]}</b>{t}</button>)}</nav><small>Solana · Mainnet data</small></aside>
 <main><div className="title"><div><h1>{tab==='Start'?'EventShield':tab==='Sample'?'Guided hedge walkthrough':tab==='Portfolio'?'Portfolio & trade':tab==='Discover'?'Event discovery':tab==='Protection'?'Protection builder':'Activity & monitoring'}</h1></div><button className="secondary" onClick={()=>R(refresh+1)}>↻ Refresh</button></div>

 {tab==='Start'&&<section className="entry">
  <div className="status-row">
   <span className="status-chip live">Live Solana mainnet data</span>
   <span className="status-chip sim">Wallet-free sample included</span>
   <span className="status-chip warn">Read-only · Live execution disabled</span>
  </div>
  <h2>Stay in your trade. Hedge against the event, not your conviction.</h2>
  <p>A perpetual trade gains or loses as an asset&apos;s price moves, while a prediction market pays $1 per contract if a specific price event happens. EventShield lets you test a trade, see what you could lose in a drop or spike, and size a conditional event hedge before risking funds.</p>
  <div className="steps-grid">
   <div><small>Step 1</small><b>Choose your trade</b><span>Pick a real Phoenix position or try a sample BTC, ETH, or SOL trade.</span></div>
   <div><small>Step 2</small><b>Understand risk</b><span>See your dollar loss if the market moves against you.</span></div>
   <div><small>Step 3</small><b>Explore protection</b><span>Compare verified direct BTC hedges against research-only markets.</span></div>
   <div><small>Step 4</small><b>Size your hedge</b><span>Choose a spending budget or a target percentage of loss to offset.</span></div>
   <div><small>Step 5</small><b>Compare outcomes</b><span>See requested vs. attainable protection, net payout, and limits.</span></div>
  </div>
  <div className="controls">
   <button type="button" className="primary" onClick={()=>nav('Sample')}>Try a sample trade →</button>
   <button type="button" className="secondary" onClick={()=>{W('Protect Existing Position');V('My wallet');nav('Portfolio')}}>Protect an existing trade</button>
   <button type="button" className="secondary" onClick={()=>nav('Discover')}>Explore live markets</button>
  </div>
  <p>Complete the full guided walkthrough without connecting a wallet or using funds.</p>
 </section>}

 {tab==='Sample'&&<Walkthrough finish={()=>nav('Portfolio')} explore={()=>nav('Discover')}/>}

 {tab==='Portfolio'&&<>
  <div className="mode">{(owner?['My wallet','Simulate','Inspect trader']:['Simulate','My wallet','Inspect trader']).map(m=><button aria-pressed={m===mode} onClick={()=>{V(m);P('')}} key={m}>{m}</button>)}</div>

  {mode==='Inspect trader'&&<section><h2>Inspect public trader</h2><label>Public authority<input value={authority} onChange={e=>A(e.target.value)}/></label><Button onClick={()=>J(authority)}>Inspect</Button> <button onClick={()=>{const addr='BJsbrDPdpxvzP35TYJ7gmrcumqxVSqwDeEb4Gg3aV4Ax';A(addr);J(addr)}}>Use public example</button></section>}

  {mode==='My wallet'&&owner&&<section>
   <h2>Wallet holdings (read-only)</h2>
   <p className="wallet-note">Connected account: <code>{owner}</code>{balances.data?' · Refreshed '+new Date(balances.data.refreshedAt).toLocaleTimeString()+' (slot '+balances.data.slot+')':''}. Wallet tokens are shown separately from Phoenix collateral and Jupiter prediction positions.</p>
   {balances.error?<p role="alert">{balances.error}</p>:!balances.data?<p>Loading wallet balances…</p>:<>
    <div className="wallet-balances">
     <div><span>Estimated priced value</span><b>{balances.data.unpricedCount&&!balances.data.pricedCount?'Unavailable':usd(balances.data.totalPricedUsdMicro)}</b></div>
     <div><span>SOL</span><b>{balances.data.solUi} SOL</b></div>
     <div><span>USDC</span><b>${balances.data.usdcUi}</b></div>
     <div><span>Prediction positions</span><b>{positions.data?String(positions.data.data.length):positions.error?'Unavailable':'Loading…'}</b></div>
    </div>
    {balances.data.holdings.length===0?(
     <p>No fungible SOL or SPL/Token-2022 balances found in this wallet.</p>
    ):(
     <details open={balances.data.holdings.length<=6}>
      <summary>All wallet tokens ({balances.data.holdings.length} · {balances.data.pricedCount} priced{balances.data.unpricedCount?', '+balances.data.unpricedCount+' unpriced':''})</summary>
      <div className="holdings-list">
       {balances.data.holdings.map(h=>(
        <div key={h.mint} className="holding-row">
         <div><strong>{h.symbol}</strong> <small>{h.name}{h.mint!=='native:SOL'&&<details><summary>Mint address</summary><code>{h.mint}</code></details>}{h.program==='token-2022'?' · Token-2022':''}{h.accountCount>1?' · '+h.accountCount+' accounts':''}</small></div>
         <div className="holding-val"><b>{h.uiAmount} {h.symbol}</b> <small>{h.priceStatus==='priced'?usd(h.usdValueMicro):'Price unavailable'}</small></div>
        </div>
       ))}
      </div>
     </details>
    )}
   </>}
  </section>}

  {mode!=='Simulate'&&<section>
   <h2>Phoenix perpetuals · {label}</h2>
   {!person?<p>{mode==='My wallet'?'Connect a wallet to view its Phoenix perpetuals positions.':'Enter a public trader authority above.'}</p>
   :trader.error?<p>{trader.error}</p>
   :!trader.data?<p>Loading Phoenix trader state…</p>
   :<>
    <p>Verified at slot {trader.data.slot}</p>
    {!trader.data.accounts.some(a=>a.positions.length)&&(
     <div>
      <p>No active Phoenix perpetual positions found for this wallet.</p>
      {mode==='My wallet'&&<>
       <div className="empty-actions">
        <Button onClick={()=>nav('Sample')}>Try a sample trade →</Button>
        <Button variant="outline" onClick={()=>{V('Simulate');P('')}}>Simulate a trade</Button>
       </div>
       <details className="advanced-setup">
        <summary>Advanced account setup (Phoenix registration inspection)</summary>
        <p className="wallet-note">Inspect unsigned Phoenix trader registration terms. Live execution remains disabled.</p>
        <CollateralReview owner={owner}/>
       </details>
      </>}
     </div>
    )}
    {trader.data.accounts.map(acc=><details key={acc.index} open={acc.index===0}><summary>Subaccount {acc.index} · {acc.positions.length} positions</summary><p>Phoenix collateral equity {acc.equity?.ui??'unavailable'} · Withdrawable {acc.withdrawable?.ui??'unavailable'}</p>{acc.positions.map(row=><button key={row.source.symbol} onClick={()=>{P(acc.index+'-'+row.source.symbol);nav('Protection')}}>{row.source.symbol} · {row.normalized?.units??row.source.basePositionLots+' lots'} · PnL {usd(row.normalized?.unrealized)}</button>)}</details>)}
   </>}
  </section>}

  {/* Never display hypothetical BTC LONG exposure as though it belongs to an empty connected wallet */}
  {(mode==='Simulate'||hasWalletPosition)&&<article className="hero">
   <div>
    <span className="pill">{label}</span>
    <p>{mode==='Simulate'?'Hypothetical notional':'Selected position notional'}</p>
    <strong>{mode==='Simulate'&&!ref.data?(ref.error?'Price unavailable':'Loading price…'):usd(mode==='Simulate'?notional:actual?.normalized?.notional)}</strong>
    <p>{mode==='Simulate'&&ref.stale?'Last known price · ':''}{quantity||'—'} {activeAsset} · {direction.toUpperCase()}</p>
   </div>
   <div className="orbit" aria-hidden="true">◇</div>
  </article>}

  {mode==='Simulate'&&<section>
   <h2>Configure simulated trade</h2>
   <div className="controls">
    <label>Asset
     <select aria-label="Simulated asset" value={asset} onChange={e=>{const next=e.target.value as SupportedAsset;setAsset(next);Q(ASSET_META[next].defaultQty)}}>
      <option value="BTC">BTC (Live Phoenix + Verified hedges)</option>
      <option value="ETH">ETH (Live Phoenix risk simulation)</option>
      <option value="SOL">SOL (Live Phoenix risk simulation)</option>
     </select>
    </label>
    <label>Direction<select value={side} onChange={e=>S(e.target.value)}><option value="long">{asset} long</option><option value="short">{asset} short</option></select></label>
    {field('Quantity · '+asset,qty,Q)}
    {field('Assumed leverage · ×',leverage,L)}
   </div>
   {asset!=='BTC'&&<p className="warning"><strong>{asset} simulation only:</strong> Live Phoenix {asset} pricing is used for exposure modeling. Verified direct Jupiter hedges are currently BTC-only—use the guided Sample tab to explore simulated {asset} event outcomes.</p>}
   <p>Leverage is a simulation assumption. Liquidation price depends on actual account collateral.</p>
   <p>{asset} reference ask · {ref.data?'$'+ref.data.price:ref.error??'Loading…'}{ref.data&&(' · '+(ref.stale||Date.now()-ref.data.at>90000?'Last known':'Updated')+' '+new Date(ref.data.at).toLocaleTimeString())}{ref.data&&ref.error&&' · '+ref.error}</p>
  </section>}

  {hasWalletPosition&&<button type="button" className="primary" onClick={()=>nav('Protection')}>Find protection for this position →</button>}
  {(mode==='Simulate'||hasWalletPosition)&&<div className="pair">
   <section><h2>Event exposure</h2><p>{current?.title??markets.error??'Discover matching price thresholds'} · {direction==='long'?'Downside':'Upside'}</p><Button onClick={()=>nav('Discover')}>Explore events →</Button></section>
   <section><h2>Protection sizing</h2><p>{days} day horizon · ${budget} hypothetical budget</p><Button variant="outline" onClick={()=>nav(usable?'Protection':'Sample')}>{usable?'Build protection →':'Open guided sample →'}</Button></section>
  </div>}
  {(mode==='Simulate'||hasWalletPosition)&&<section><h2>{a?.cases.length?'Scenario comparison':'Historical scenario example'}</h2><p>{a?.cases.length?label:'Day 2 evidence · simulated 0.001 BTC long · $55K touch'}</p>{chart(a?.cases.length?a.cases:sample)}</section>}
 </>}

 {tab==='Discover'&&<>
  <section>
   <h2>Verified direct BTC hedges ({direction==='long'?'Downside':'Upside'})</h2>
   <p>Live open Jupiter markets matching BTC/USDT price thresholds that can be checked against full historical eligibility and order-book depth.</p>
   <div className="controls">
    <label>Sort direct hedges<select value={sort} onChange={e=>Y(e.target.value)}><option>Venue order</option><option>Soonest expiry</option></select></label>
    <label>Filter markets<input placeholder="Search title, asset, or market ID" value={filter} onChange={e=>K(e.target.value)}/></label>
   </div>
   {markets.error&&<p role="alert">{markets.error}</p>}
   {!markets.data&&!markets.error&&<p>Loading Jupiter events…</p>}
   {markets.data&&!filteredDirect.length&&<p>No verified direct BTC hedge matches this filter. Try clearing the filter or explore the guided sample.</p>}
   {filteredDirect.map(m=><details key={m.marketId}><summary>{m.title} <small>{m.marketId} · Verified direct candidate</small></summary><p>{m.rulesPrimary}</p><Button disabled={m.status!=='open'||m.tradable===false} onClick={()=>{setAsset('BTC');I(m.marketId);nav('Protection')}}>Assess contract →</Button></details>)}
  </section>

  <section>
   <h2>Other markets to explore <span className="research-badge">Research only — not a verified hedge</span></h2>
   <p>Real open Jupiter markets that may relate to broader crypto or macro catalysts, but whose protective relationship to your perpetual position has <strong>not</strong> been mathematically or historically verified.</p>
   {!markets.data&&!markets.error&&<p>Loading broader markets…</p>}
   {markets.data&&!filteredResearch.length&&<p>No additional open markets match this filter.</p>}
   {filteredResearch.map(m=><details key={m.marketId}><summary>{m.title} <span className="research-badge">Research only</span> <small>{m.marketId}</small></summary><p>{m.rulesPrimary??'Resolution rules provided by Jupiter Prediction Markets.'}</p><p className="wallet-note">Research only — not a verified hedge. EventShield does not calculate hedge coverage or suitability for unverified catalyst markets.</p></details>)}
  </section>
 </>}

 {tab==='Protection'&&usable&&quantity&&<details><summary>Interactive guided sizer (budget vs. loss offset)</summary><Walkthrough key={[person,activeAsset,quantity,direction].join(':')} seed={{asset:activeAsset,qty:quantity,side:direction,entry:mode==='Simulate'?undefined:actual?.source.entryPriceUsd??undefined,observed:mode!=='Simulate'&&!!actual?.normalized,reference:mode!=='Simulate'&&actual?.normalized?.reference?String(Number(actual.normalized.reference)/1e6):ref.data?.price}} review={(market,b,t)=>{I(market);B(b);G(t);R(x=>x+1);document.getElementById('strategy-review')?.scrollIntoView()}} finish={()=>nav('Activity')}/></details>}

 {tab==='Protection'&&<>
  <section>
   <h2>{label} · {quantity||'—'} {activeAsset} {direction}</h2>
   <div className="status-row">
    <span className={mode==='Simulate'?'status-chip sim':'status-chip live'}>{mode==='Simulate'?'Simulated position':'Observed on-chain position'}</span>
    <span className="status-chip live">Live Jupiter indicative book</span>
    <span className="status-chip warn">Preview only · Execution disabled</span>
   </div>
   {!usable&&<p className="warning">Verified direct Jupiter prediction hedges are currently BTC-only. Switch to BTC or use the Sample tab for {activeAsset} risk simulation.</p>}
   <p className="wallet-note">Enter either your maximum spending budget or desired loss offset percentage. EventShield caps the order at whichever limit is reached first, plus visible order-book depth and the $5 venue minimum.</p>
   <div className="controls">
    {field('Protection budget · USD',budget,B)}
    {field('Desired loss offset · %',target,G)}
    {field('Protection horizon · days',days,D)}
    {field('Assumed fee · %',fee,F)}
   </div>
   <label>Event contract<select value={current?.marketId??''} onChange={e=>I(e.target.value)}>{events.map(m=><option key={m.marketId} value={m.marketId}>{m.title} · {m.marketId}</option>)}</select></label>
  </section>
  <section>
   <h2>{status}</h2>
   <p>Market data {a?new Date(a.ref.at).toLocaleString():'unavailable'} · {a?.side??'—'} · indicative book</p>
   <p>{a?.history?.state??'History unavailable'}{a?.history?.reason?' · '+a.history.reason:''}</p>
   <p>{a?.result.quality.reasons.join(' · ')}</p>
   {!a?.result.suitable&&<button type="button" className="secondary" onClick={()=>nav('Discover')}>Explore other events</button>}
   {plan&&<>
    <div className="controls">
     <div>Requested protection<strong>{target}% · up to ${budget}</strong></div>
     <div>Actual attainable offset<strong>{Number(plan.estimatedCoverageBps)/100}%</strong></div>
     <div>Estimated hedge cost<strong>{usd(plan.cost)}</strong></div>
     <div>Net payout if win<strong>{usd(a?.netWinning)}</strong></div>
    </div>
    <p>Contracts {Number(plan.contracts)/1e6} · Gross winning payout {usd(plan.contracts)} · Modeled loss at threshold {usd(a?.loss)} · Assumed fees {usd(plan.fees)} · Unused budget {usd(String(Math.max(0,Number(decimal(budget))-Number(plan.cost)-Number(plan.fees))))} · Minimum order $5</p>
    {plan.warning&&<p className="warning">{plan.warning}</p>}
    {plan.highPremium&&<p className="warning">High premium exceeds 50¢ per contract.</p>}
   </>}
   {a&&<details><summary>Resolution rules, depth &amp; basis risks</summary><p>{a.market.rulesPrimary}</p><p>Buy-side depth {a.levels.map(l=>usd(l.ask)+' × '+Number(l.size)/1e6).join(' · ')}</p><p>Expiry {new Date(Number(a.market.closeTime)*1000).toLocaleString()} · Observation history verified through {a.history?new Date(a.history.cutoff).toLocaleString():'unavailable'}</p><p>{a.result.quality.basis.reference} · Settlement time unavailable.</p></details>}
  </section>
  {a?.cases.length? <section><h2>Conditional payoff (indicative)</h2>{chart(a.cases)}<div className="table-wrap"><table><thead><tr><th>Scenario</th><th>Perp</th><th>Combined</th></tr></thead><tbody>{a.cases.map(r=><tr key={r.name}><td>{r.name}</td><td>{usd(r.perp)}</td><td>{usd(r.combined)}</td></tr>)}</tbody></table></div></section>:null}
  <section id="strategy-review">
   <h2>Execution review</h2>
   <select aria-label="Execution workflow" value={workflow} onChange={e=>W(e.target.value)}><option>Protect Existing Position</option><option>Open Protected Position</option></select>
   <p>{workflow==='Open Protected Position'?'First inspect the hedge purchase. A keeper must fill the order. Recalculate the perp size using actual contracts and spending, then review the separate Phoenix leg. Until both legs reconcile, the strategy is incomplete.':'Verify wallet ownership, current exposure and a fresh executable quote.'}</p>
   <p className="warning">Execution checks pending. Simulated exposure has no underlying wallet position. The liquidation boundary is unknown. Event payouts cannot fund immediate Phoenix margin.</p>
   {owner&&mode==='Simulate'&&workflow==='Open Protected Position'&&a?.result.suitable&&<Prepare key={[owner,quantity,direction,current?.marketId,budget,target,days,fee,refresh].join('|')} label="Inspect unsigned first leg" payload={{owner,mode,action:'open-hedge',id:a.market.marketId,qty:quantity,side:direction,budget,target,days,fee}}/>}
   {owner&&mode==='My wallet'&&workflow==='Protect Existing Position'&&actual&&a?.result.suitable&&<Prepare key={[owner,positionKey,actual.source.basePositionLots,id,budget,target,days,fee,refresh].join('|')} label="Prepare unsigned hedge" payload={{owner,mode,action:'buy',subaccount:Number(positionKey.split('-')[0]),expectedLots:actual.source.basePositionLots,id:a.market.marketId,budget,target,days,fee}}/>}
   <button disabled>Preview only · Submission disabled</button>
  </section>
 </>}

 {tab==='Activity'&&<section>
  <h2>Jupiter prediction positions</h2>
  {pendingSignActive&&<div className="warning" role="status"><p><strong>Awaiting wallet signature.</strong> Complete signing in your wallet app, or clear this pending request if you cancelled.</p><button type="button" className="secondary" onClick={cancelPendingSign}>Clear pending request</button></div>}
  <p>{owner?positions.error??(positions.data?positions.data.data.length+' prediction positions':'Refreshing venue positions…'):'Connect a wallet to read current venue positions.'}</p>
  {positions.data?.data.map((v,i)=><details key={i}><summary>{String(v.marketId??'Event position')}</summary><p>Position {String((v.pubkey??v.positionPubkey)??'unavailable')} · Value {usd(v.valueUsd as string)} · Claimable {String(v.claimable??'unknown')}</p><Prepare key={owner+String((v.pubkey??v.positionPubkey))} label="Inspect unsigned sale" payload={{owner,position:(v.pubkey??v.positionPubkey),action:'sell'}}/>{v.claimable===true&&<Prepare label="Inspect unsigned claim" payload={{owner,position:(v.pubkey??v.positionPubkey),action:'claim'}}/>}</details>)}
  <p>Order confirmation and actual acquired exposure are tracked separately. No confirmed EventShield fills in this session.</p>
  {owner&&<><WalletReceipts owner={owner}/><CollateralReview key={owner} owner={owner}/></>}
  <Recovery/>
 </section>}

 <footer>EventShield <span>Non-custodial · Read-only workspace</span></footer></main></div></>
}
