import {inspectRoutedBuy} from '../../../transactions/routed-buy'
import {managedContext} from '../../../transactions/jupiter-execution'
import {inspectOrderCustody} from '../../../transactions/order-custody'
import {inspectSignatures} from '../../../transactions/signatures'
import {exitApproval} from '../../../transactions/exit'
import {PublicKey} from '@solana/web3.js'
import {jupiter,request} from '../../../venues/jupiter'
import {phoenix} from '../../../venues/phoenix'
import {analysis} from '../../../product/analysis'
import {inspectForReview} from '../../../transactions/review'
import {readRpc} from '../../../rpc/read'
import {keepVerifiedApproval,messageDigest} from '../../../transactions/submission'
import {VersionedTransaction} from '@solana/web3.js'
import {fundingEvidence} from '../../../transactions/funding'
import {escrowForOrder} from '../../../transactions/escrow'
import {inspectBuyEffects} from '../../../transactions/buy-effects'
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
  let quotedTarget:bigint|undefined,plannedFees:bigint|undefined
  let terms:BuyTerms|undefined
  let holding:Record<string,unknown>|undefined
  let build
  if(b.action==='open-hedge'){
   if(b.mode!=='Simulate')throw Error('Proposed exposure required')
   const q=new URLSearchParams({id:String(b.id),qty:String(b.qty),side:String(b.side),budget:String(b.budget),target:String(b.target),days:String(b.days),fee:String(b.fee)})
   const a=await analysis(q)
   if(!a.result.suitable||!a.plan)throw Error('Fresh suitability checks failed')
   quotedTarget=a.plan.desiredNetPayout;plannedFees=a.plan.fees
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
   quotedTarget=a.plan.desiredNetPayout;plannedFees=a.plan.fees
   terms={owner,marketId:a.market.marketId,isYes:a.side==='YES',deposit:a.plan.cost,budget:decimal(String(b.budget))}
   build=await jupiter.buy(owner,a.market.marketId,a.side==='YES',a.plan.cost)
  }else if(b.action==='sell'||b.action==='claim'){
   const held=await jupiter.positions(owner) as {data:{pubkey?:string;positionPubkey?:string;ownerPubkey:string;claimable:boolean}[]}
   const position=held.data.find(p=>p.ownerPubkey===owner&&(p.pubkey??p.positionPubkey)===b.position)
   if(!position||b.action==='claim'&&position.claimable!==true)throw Error('Position missing or not claimable')
   holding=position
   build=b.action==='sell'?await jupiter.sell(owner,new PublicKey(b.position).toBase58()):await jupiter.claim(owner,new PublicKey(b.position).toBase58())
  }else throw Error('Unknown operation')
  if(!build.transaction)throw Error('Venue returned no unsigned transaction')
  const wire=build.transaction
  const expected=terms
  const details=await readRpc(async c=>{
    let review=await inspectForReview(c,wire,owner)
    // Retry the same unsigned message only when the RPC snapshots crossed a slot boundary.
    for(let attempt=1;expected&&build.execution&&attempt<6&&review.preSlot!==review.simulationSlot;attempt++){
      review=await inspectForReview(c,wire,owner)
    }
    const quote=expected?compareBuyTerms(build,expected,await c.getBlockHeight('confirmed')):null
    const fee=await c.getFeeForMessage(VersionedTransaction.deserialize(Buffer.from(wire,'base64')).message,'confirmed')
    // A venue-supplied destination by itself cannot establish escrow ownership.
    const escrow=expected&&typeof quote?.order==='string'?await escrowForOrder(c,review,quote.order,expected.deposit):undefined
    const routed=Boolean(expected&&build.execution)
    const finances=expected&&routed?await inspectRoutedBuy(c,review,build,expected,fee.value):expected?inspectBuyEffects(review,expected,escrow,fee.value):null
    if(quote&&expected){
      const quantity=BigInt(quote.contractsMicro??'0')
      if(quotedTarget===undefined||plannedFees===undefined||expected.deposit+plannedFees>expected.budget||
        quantity-expected.deposit-plannedFees<=0n||quantity-expected.deposit-plannedFees-quotedTarget>=10000n)
        quote.reasons.push('Build quantity and net payout exceed sizing limits or costs are unavailable')
    }
    const funding=expected?await fundingEvidence(c,expected,fee.value,review.simulationSlot):null
    const exit=holding?await exitApproval(c,review,build,owner,b.position,b.action,holding):null
    const order=build.order as Record<string,unknown>|undefined
    const custody=expected&&!routed&&order?.orderPubkey&&order.orderAtaPubkey?inspectOrderCustody(review,order):null
    const signatures=inspectSignatures(VersionedTransaction.deserialize(Buffer.from(wire,'base64')))
    return {...review,quote,finances,funding,exit,custody,signatures}
  })
  if(!details.requiredSigners.includes(owner))throw Error('Owner is not a required signer')
  let diagnosticReview=null
  let approval=null
  if(expected&&details.quote&&details.finances&&details.funding){
    const expires=Date.now()+10000
    const digest=messageDigest(VersionedTransaction.deserialize(Buffer.from(wire,'base64')))
    const submission=build.execution?'venue':'rpc'
    const reasons=[...details.quote.reasons,...details.finances.reasons,...details.funding.reasons,...(details.custody?.reasons??[]),
      ...(build.execution&&details.signatures.some(s=>s.key!==owner&&s.status!=='valid')?['Managed signer pre-signature is missing or invalid']:[])]
    if(!reasons.length&&process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED!=='true'&&process.env.NEXT_PUBLIC_LIVE_EXECUTION_ENABLED!=='true'){
      diagnosticReview={kind:'diagnostic-only',actionable:false,messageDigest:digest,owner,network:'solana:mainnet',market:expected.marketId,order:details.quote.order,depositMicro:expected.deposit.toString(),expires,lastValidHeight:details.quote.lastValidBlockHeight,simulationSlot:details.simulationSlot}
    }
    const review=keepVerifiedApproval({owner,digest,expires,network:'solana:mainnet',venue:'jupiter',intent:b.action,order:String(details.quote.order),effects:{finances:details.finances,funding:details.funding,market:expected.marketId,isYes:expected.isYes,depositMicro:expected.deposit.toString(),subaccount:b.subaccount??null,expectedLots:b.expectedLots??null},lastValidHeight:Number(details.quote.lastValidBlockHeight),
      source:submission==='venue'?'jupiter':'rpc',context:build.execution?managedContext(build.execution):undefined},
      reasons)
    if(review)approval={leg:[b.action,expected.marketId,b.subaccount??'default',expected.isYes].join('/'),association:{strategy:b.action==='open-hedge'?{qty:String(b.qty),side:b.side,budget:String(b.budget),target:String(b.target),days:String(b.days),fee:String(b.fee)}:undefined,workflow:b.action==='buy'?'existing':'open',subaccount:b.subaccount??null,expectedLots:b.expectedLots??null,position:details.quote.position,isYes:expected.isYes,blockhash:VersionedTransaction.deserialize(Buffer.from(wire,'base64')).message.recentBlockhash,lastValidHeight:Number(details.quote.lastValidBlockHeight)},owner,market:expected.marketId,order:details.quote.order,wire,validUntil:expires,submission,messageId:digest,review}
  }
  return Response.json({stage:'transaction prepared',asOf:Date.now(),details,diagnosticReview,approval:approval??details.exit?.approval??null},{headers:{'cache-control':'no-store'}})
 }catch(e){return Response.json({error:String(e instanceof Error?e.message:e).replace(/https?:\/\/\S+/g,'[upstream]')},{status:400})}
}
