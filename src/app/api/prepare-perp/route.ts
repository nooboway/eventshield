import {keepVerifiedApproval,messageDigest} from '../../../transactions/submission'
import {VersionedTransaction} from '@solana/web3.js'
import {orderHistory} from '../../../venues/order-history'
import {Side} from '@ellipsis-labs/rise'
import {PublicKey} from '@solana/web3.js'
import {jupiter,request} from '../../../venues/jupiter'
import {phoenix} from '../../../venues/phoenix'
import {analysis} from '../../../product/analysis'
import {verifiedFill} from '../../../product/fill'
import {resizeTerminalHedge} from '../../../product/resizing'
import {baseUnits,decimal} from '../../../risk/engine'
import {readRpc} from '../../../rpc/read'
import {compile} from '../../../transactions/inspect'
import {verifyPhoenixOrder} from '../../../transactions/phoenix-review'
import {inspectForReview} from '../../../transactions/review'
type Row=Record<string,unknown>
export async function POST(req:Request){
 try{
   if(req.headers.get('origin')!==new URL(req.url).origin)return Response.json({error:'Same origin required'},{status:403})
   const country=req.headers.get('x-vercel-ip-country')
   if(process.env.VERCEL&&(!country||['US','KR'].includes(country)))return Response.json({error:'Regional restriction'},{status:403})
   const b=await req.json()
   const owner=new PublicKey(b.owner).toBase58(),order=new PublicKey(b.order).toBase58(),position=new PublicKey(b.position).toBase58()
   if(b.workflow!=='open'||typeof b.market!=='string'||!['short','long'].includes(b.side))throw Error('Invalid proposed exposure')
   const ph=phoenix()
   const [orderState,history,positions,state,markets]=await Promise.all([
     request<{status:string}>('/orders/status/'+order),orderHistory(owner,order),
     jupiter.positions(owner) as Promise<{data:Row[]}>,ph.trader(owner),ph.markets()
   ])
   const a=await analysis(new URLSearchParams({id:b.market,side:b.side,qty:b.qty,budget:b.budget,target:b.target,days:b.days,fee:b.fee}))
   if(!a.result.suitable)throw Error('Updated strategy is unsuitable')
   const held=positions.data.find(p=>(p.pubkey??p.positionPubkey)===position)
   const fill=verifiedFill({owner,order,position,market:b.market,isYes:a.side==='YES'},orderState.status,history,held)
   if(!fill)throw Error('Terminal order-specific fill and costs unavailable')
   const sub=state.snapshot.subaccounts.find(s=>s.subaccountIndex===0),m=markets.find(m=>m.symbol==='BTC')
   if(!sub||!m||!sub.margin?.withdrawableQuoteCollateral||sub.positions?.some(p=>p.symbol==='BTC'&&BigInt(p.basePositionLots)!==0n))throw Error('Default BTC subaccount unavailable or existing exposure changed')
   const qty=decimal(String(b.qty),m.baseLotsDecimals),scale=10n**BigInt(m.baseLotsDecimals)
   const reserve=decimal(String(b.reserve))
   if(reserve<=0n)throw Error('Positive recovery reserve required')
   const sized=resizeTerminalHedge({status:'filled',contractsMicro:BigInt(fill.contractsMicro),paidMicro:BigInt(fill.costMicro),feesMicro:BigInt(fill.feesMicro),
     targetBps:decimal(String(b.target),2),lossPerBtcMicro:a.loss*scale/qty,lotScale:scale,requestedLots:qty,
     remainingCollateralMicro:decimal(sub.margin.withdrawableQuoteCollateral.ui),recoveryReserveMicro:reserve,
     initialMarginPerBtcMicro:decimal(a.ref.price)})
   const units=baseUnits(sized.lots,m.baseLotsDecimals)
   const ix=await ph.order(owner,'BTC',units,b.side==='long'?Side.Bid:Side.Ask,false)
   const inspection=await readRpc(async c=>{
     const hash=await c.getLatestBlockhash('confirmed'),wire=compile(owner,hash.blockhash,ix)
     const orderCheck=verifyPhoenixOrder(wire,owner,ix),simulation=await inspectForReview(c,wire,owner)
     const tx=VersionedTransaction.deserialize(Buffer.from(wire,'base64'))
     const fee=(await c.getFeeForMessage(tx.message,'confirmed')).value
     const reasons:string[]=[]
     if(fee===null||simulation.simulationError||simulation.preSlot!==simulation.simulationSlot||simulation.requiredSigners.join()!==owner)reasons.push('Phoenix simulation, fee or signer unresolved')
     for(const e of simulation.effects){
       if(e.beforeLamports===null||e.afterLamports===null||e.beforeProgram!==e.afterProgram||e.beforeLamports-e.afterLamports!==(e.address===owner?fee:0))reasons.push('Unexpected Phoenix account balance change')
     }
     if(simulation.tokenEffects.some(t=>!t.verified||t.delta!=='0'))reasons.push('Unexpected token movement')
     const expires=Date.now()+10000,digest=messageDigest(tx)
     const expectedLots=(b.side==='long'?sized.lots:-sized.lots).toString()
     const review=keepVerifiedApproval({owner,digest,expires,lastValidHeight:hash.lastValidBlockHeight,source:'rpc',venue:'phoenix',intent:'open-perp',
       order,network:'solana:mainnet',effects:{position,market:b.market,expectedLots,subaccount:0,fee,fill,margin:sized.margin.toString()}},reasons)
     const approval=review?{review,owner,wire,validUntil:expires,market:b.market,order,submission:'rpc',leg:'open-perp/'+order,messageId:digest,
       association:{workflow:'open',subaccount:0,expectedLots,position,isYes:a.side==='YES',blockhash:hash.blockhash,lastValidHeight:hash.lastValidBlockHeight}}:null
     return {order:orderCheck,simulation,reasons,approval}
   })
   return Response.json({stage:'resized unsigned order',quantity:units,marginAssumption:'full notional',reserveAssumption:b.reserve,fill,inspection},{headers:{'cache-control':'no-store'}})
 }catch(e){return Response.json({error:String(e instanceof Error?e.message:e).replace(/https?:\/\/\S+/g,'[upstream]')},{status:400})}
}


