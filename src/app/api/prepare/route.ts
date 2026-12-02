import {PublicKey} from '@solana/web3.js'
import {jupiter,request} from '../../../venues/jupiter'
import {phoenix} from '../../../venues/phoenix'
import {analysis} from '../../../product/analysis'
import {inspectForReview} from '../../../transactions/review'
import {readRpc} from '../../../rpc/read'
import {compareBuyTerms,type BuyTerms} from '../../../transactions/buy-terms'
import {decimal} from '../../../risk/engine'
export async function POST(req:Request){
 try{
  const origin=req.headers.get('origin')
  if(!origin||new URL(origin).host!==req.headers.get('host'))return Response.json({error:'Same-origin preparation required'},{status:403})
  const country=req.headers.get('x-vercel-ip-country')
  if(process.env.VERCEL&&(!country||['US','KR'].includes(country)))return Response.json({error:'Regional restriction'},{status:403})
  const b=await req.json(),owner=new PublicKey(b.owner).toBase58()
  const status=await request<{trading_active:boolean}>('/trading-status')
  if(status.trading_active!==true)throw Error('Trading status unavailable')
  let terms:BuyTerms|undefined
  let build
  if(b.action==='open-hedge'){
   if(b.mode!=='Simulate')throw Error('Proposed exposure required')
   const q=new URLSearchParams({id:String(b.id),qty:String(b.qty),side:String(b.side),budget:String(b.budget),target:String(b.target),days:String(b.days),fee:String(b.fee)})
   const a=await analysis(q)
   if(!a.result.suitable||!a.plan)throw Error('Fresh suitability checks failed')
   terms={owner,marketId:a.market.marketId,isYes:a.side==='YES',deposit:a.plan.cost,budget:decimal(String(b.budget))}
   build=await jupiter.buy(owner,a.market.marketId,a.side==='YES',a.plan.cost)
  }else if(b.action==='buy'){
   if(b.mode!=='My wallet')throw Error('Connected position required')
   const state=await phoenix().trader(owner)
   const row=state.snapshot.subaccounts.find(s=>s.subaccountIndex===b.subaccount)?.positions?.find(p=>p.symbol==='BTC')
   if(!row||row.basePositionLots!==b.expectedLots||!row.basePositionUnits)throw Error('Underlying position unavailable or changed')
   const q=new URLSearchParams({id:String(b.id),qty:row.basePositionUnits.replace('-',''),side:BigInt(row.basePositionLots)>0n?'long':'short',budget:String(b.budget),target:String(b.target),days:String(b.days),fee:String(b.fee)})
   const a=await analysis(q)
   if(!a.result.suitable||!a.plan)throw Error('Fresh suitability checks failed')
   terms={owner,marketId:a.market.marketId,isYes:a.side==='YES',deposit:a.plan.cost,budget:decimal(String(b.budget))}
   build=await jupiter.buy(owner,a.market.marketId,a.side==='YES',a.plan.cost)
  }else if(b.action==='sell'||b.action==='claim'){
   const held=await jupiter.positions(owner) as {data:{positionPubkey:string;claimable:boolean}[]}
   const position=held.data.find(p=>p.positionPubkey===b.position)
   if(!position||b.action==='claim'&&position.claimable!==true)throw Error('Position missing or not claimable')
   build=b.action==='sell'?await jupiter.sell(owner,position.positionPubkey):await jupiter.claim(owner,position.positionPubkey)
  }else throw Error('Unknown operation')
  if(!build.transaction)throw Error('Venue returned no unsigned transaction')
  const wire=build.transaction
  const expected=terms
  const details=await readRpc(async c=>({...await inspectForReview(c,wire,owner),quote:expected?compareBuyTerms(build,expected,await c.getBlockHeight('confirmed')):null}))
  if(!details.requiredSigners.includes(owner))throw Error('Owner is not a required signer')
  return Response.json({stage:'transaction prepared',asOf:Date.now(),details},{headers:{'cache-control':'no-store'}})
 }catch(e){return Response.json({error:String(e instanceof Error?e.message:e).replace(/https?:\/\/\S+/g,'[upstream]')},{status:400})}
}




