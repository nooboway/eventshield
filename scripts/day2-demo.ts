import {phoenix} from '../src/venues/phoenix'
import {jupiter,request} from '../src/venues/jupiter'
import {decimal,asks,assess,size,scenario,touch,value,type Market,type Exposure} from '../src/risk/engine'
import {setTimeout as wait} from 'node:timers/promises'
const log=(data:unknown)=>console.log(JSON.stringify(data,(_,v)=>typeof v==='bigint'?String(v):v))
const book=await phoenix().book('BTC')
const p:Exposure={asset:'BTC',lots:10n,exponent:4,entry:null,reference:decimal(String(book.asks[0][0])),liquidation:null}
log({at:new Date().toISOString(),simulated:p,phoenixSlot:book.slot})
const page=await jupiter.events('crypto')
const ids=new Set(['POLY-701501','POLY-7468905','POLY-7468908','POLY-1339767'])
for(const event of page.data)for(const m of event.markets??[])if(m.title.startsWith('↓'))ids.add(m.marketId)
for(const id of [...ids].slice(0,5)){
 try{
  await wait(2200)
  const m=await request<Market>('/markets/'+id)
  await wait(2200)
  const raw=await request<{no_dollars:string[][];yes_dollars:string[][]}>("/orderbook/"+id),levels=asks(raw.no_dollars,"dollars")
  const now=Math.floor(Date.now()/1000),quality=assess(m,p,levels,now,now+86400,now)
  log({id,title:m.title,status:m.status,close:m.closeTime,quality,top:levels[0],bid:raw.yes_dollars.at(-1)})
  if(!quality.eligible||!quality.threshold)continue
  const t=quality.threshold,loss=-value(p,t-p.reference)
  const plan=size(levels,{budget:10_000_000n,minOrder:5_000_000n,maxOrder:null,loss,targetBps:10000n,feeBps:100n})
  log({id,estimated:plan,assumption:'1% illustrative fee sensitivity; live fee unavailable',scenarios:[
    [t,t,'touch and stay'],[p.reference,t,'touch then recover'],[56000n*1000000n,56000n*1000000n,'decline'],[45000n*1000000n,45000n*1000000n,'deep loss'],[70000n*1000000n,p.reference,'appreciation']
  ].map(([exit,low,label])=>scenario(p,exit as bigint,plan,touch(true,t,low as bigint,true),String(label)+'; Binance path assumed, complete observation window'))})
 }catch(e){log({id,error:String(e)})}
}

