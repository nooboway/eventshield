import {PublicKey} from '@solana/web3.js'
import {analysis,discovery,normalizeAsset,reference,simulationReference} from '../../../product/analysis'
import {phoenix} from '../../../venues/phoenix'
import {jupiter} from '../../../venues/jupiter'
import {portfolio} from '../../../risk/portfolio'
import {cached} from '../../../product/cache'
import {decimal} from '../../../risk/engine'
import {readRpc} from '../../../rpc/read'
import {readWalletPortfolio} from '../../../product/wallet-portfolio'
export const maxDuration=60
export async function GET(req:Request){
 const q=new URL(req.url).searchParams,view=q.get('view')
 const restricted=process.env.VERCEL&&(!req.headers.get('x-vercel-ip-country')||['US','KR'].includes(req.headers.get('x-vercel-ip-country')!))
 if(restricted&&['analysis','events','positions'].includes(view??''))return Response.json({error:'Prediction data restricted in this region'},{status:403})
 try{
 let data:unknown
 if(view==='reference'){
  const asset=normalizeAsset(q.get('asset'))
  data=q.get('sample')==='1'?await simulationReference(asset):await reference(asset)
 }
 else if(view==='analysis')data=await analysis(q)
 else if(view==='events')data=await discovery()
 else if(view==='positions')data=await jupiter.positions(new PublicKey(q.get('owner')||'').toBase58())
 else if(view==='balances'||view==='wallet-portfolio'){
  const ownerAddr=new PublicKey(q.get('owner')||'').toBase58()
  const [solRef,btcRef,ethRef]=await Promise.all([
   simulationReference('SOL').catch(()=>null),
   simulationReference('BTC').catch(()=>null),
   simulationReference('ETH').catch(()=>null),
  ])
  const pricesMicro:{SOL?:bigint;BTC?:bigint;ETH?:bigint}={}
  if(solRef)pricesMicro.SOL=decimal(solRef.price)
  if(btcRef)pricesMicro.BTC=decimal(btcRef.price)
  if(ethRef)pricesMicro.ETH=decimal(ethRef.price)
  data=await readRpc(conn=>readWalletPortfolio(conn,ownerAddr,pricesMicro))
 }
 else if(view==='trader'){
  const ph=phoenix(),owner=new PublicKey(q.get('owner')||'').toBase58()
  const state=await ph.trader(owner),markets=await cached('markets',60000,ph.markets)
  const metadata=new Map<string,{exponent:number;reference:bigint}>()
  // Reuse the venue's slot-consistent marked position value. This avoids an
  // orderbook round trip for every asset in a public cross-margin account.
  for(const sub of state.snapshot.subaccounts){
   for(const row of sub.positions??[]){
    const market=markets.find(m=>m.symbol===row.symbol)
    const marked=sub.margin?.positions[row.symbol]?.positionValue?.ui
    const lots=BigInt(row.basePositionLots)
    if(!market||!marked||!lots)continue
    let amount:bigint;try{amount=decimal(marked)}catch{continue}
    const e=market.baseLotsDecimals,price=e>=0?amount*10n**BigInt(e)/lots:amount/(lots*10n**BigInt(-e))
    if(price>0n)metadata.set(row.symbol,{exponent:e,reference:price})
   }
  }
  data={slot:state.slot,accounts:portfolio(state,metadata)}
 }else return Response.json({error:'Unknown view'},{status:400})
 return new Response(JSON.stringify(data,(_,v)=>typeof v==='bigint'?String(v):v),{headers:{'content-type':'application/json','cache-control':'no-store'}})
 }catch(e){return Response.json({error:e instanceof Error?e.message.replace(/https?:\/\/\S+/g,'[upstream]'):'Upstream unavailable'},{status:502})}
}


