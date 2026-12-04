import {buildOnboarding} from '../../../venues/onboarding'
import {keepVerifiedApproval,messageDigest} from '../../../transactions/submission'
import {PublicKey,VersionedTransaction} from '@solana/web3.js'
import {Side,decodeTrader} from '@ellipsis-labs/rise'
import {phoenix} from '../../../venues/phoenix'
import {decimal} from '../../../risk/engine'
import {compileMany} from '../../../transactions/inspect'
import {inspectForReview} from '../../../transactions/review'
import {readRpc} from '../../../rpc/read'
export async function POST(req:Request){
 try{
   if(req.headers.get('origin')!==new URL(req.url).origin)return Response.json({error:'Same origin required'},{status:403})
   const b=await req.json(),owner=new PublicKey(b.owner).toBase58(),p=phoenix()
   const state=await p.trader(owner),sub=state.snapshot.subaccounts.find(s=>s.subaccountIndex===0)
   const onboarding=b.action==='register'&&!sub?await buildOnboarding(owner):null
   let ixs:Parameters<typeof compileMany>[2],sequence:string[]
   if(b.action==='register'){
     if(sub)throw Error('Already registered')
     ixs=onboarding!.instructions;sequence=['register trader','grant trader capabilities']
   }else if(b.action==='deposit'||b.action==='withdraw'){
     const amount=decimal(String(b.amount))
     if(amount<=0n)throw Error('Positive amount required')
     if(b.action==='withdraw'&&(!sub?.margin?.withdrawableQuoteCollateral||amount>decimal(sub.margin.withdrawableQuoteCollateral.ui)))throw Error('Insufficient verified withdrawable collateral')
     const flow=b.action==='deposit'?await p.deposit(owner,amount):await p.withdraw(owner,amount)
     ixs=flow.instructions;sequence=ixs.map(ix=>Object.entries(flow.named).find(([,v])=>v===ix)?.[0]??'SDK instruction')
     if(!sub&&b.action==='deposit')throw Error('Complete delegated onboarding before preparing a deposit')
   }else if(b.action==='reduce'){
     const pos=sub?.positions?.find(r=>r.symbol==='BTC')
     if(!pos||!BigInt(pos.basePositionLots)||!pos.basePositionUnits)throw Error('Open BTC position required')
     ixs=[await p.order(owner,'BTC',pos.basePositionUnits.replace('-',''),BigInt(pos.basePositionLots)>0n?Side.Ask:Side.Bid,true)]
     sequence=['reduce-only BTC close']
   }else throw Error('Unsupported Phoenix action')
   const result=await readRpc(async c=>{
     const hash=await c.getLatestBlockhash('confirmed'),wire=compileMany(owner,hash.blockhash,ixs)
     let details=await inspectForReview(c,wire,owner)
     for(let i=1;onboarding&&i<6&&details.preSlot!==details.simulationSlot;i++)details=await inspectForReview(c,wire,owner)
     const denied=b.action==='deposit'&&details.simulationLogs.some(line=>line.includes('Ensure selected trader capability failed: Trader(CapabilityDenied)'))
     const blocker=denied?{code:16385,name:'TraderCapabilityDenied',reason:'Trader lacks DepositCollateral. Verify venue-supported wallet activation before preparing a funded deposit.'}:null
     const tx=VersionedTransaction.deserialize(Buffer.from(wire,'base64'))
     const fee=await c.getFeeForMessage(tx.message,'confirmed')
     let approval=null,capabilityFlags=null,registrationReview=null
     if(onboarding){
       const trader=details.effects.find(e=>e.address===onboarding.trader)
       const payer=details.effects.find(e=>e.address===owner)
       const rent=await c.getMinimumBalanceForRentExemption(5360)
       const decoded=trader?.afterData?decodeTrader(Buffer.from(trader.afterData,'base64')):null
       capabilityFlags=decoded?.state.flags??null
       const valid=details.preSlot===details.simulationSlot&&decoded?.authority===owner&&decoded.key===onboarding.trader&&decoded.traderPdaIndex===0&&decoded.traderSubaccountIndex===0&&trader?.afterProgram===ixs[0].programAddress&&details.tokenEffects.length===0&&details.simulationError===null&&details.requiredSigners.join(',')===[owner,onboarding.onboarder].join(',')&&
         fee.value!==null&&capabilityFlags===62&&trader?.beforeLamports===null&&trader.afterLamports===rent&&
         Buffer.from(trader.afterData??'','base64').length===5360&&payer?.beforeLamports!=null&&payer.afterLamports!=null&&
         payer.beforeLamports-payer.afterLamports===rent+fee.value&&
         details.effects.every(e=>[owner,onboarding.trader].includes(e.address)||(e.beforeLamports===e.afterLamports&&e.postStateReturned))
       registrationReview={verified:valid,trader:onboarding.trader,accountBytes:5360,rentLamports:rent,feeLamports:fee.value,totalLamports:fee.value===null?null:rent+fee.value,capabilityFlags,signers:details.requiredSigners}
       const digest=messageDigest(tx),expires=Date.now()+55000
       const ticket=keepVerifiedApproval({owner,digest,expires,lastValidHeight:hash.lastValidBlockHeight,source:'phoenix',
         delegatedSigner:onboarding.onboarder,context:onboarding.context,venue:'phoenix',intent:'onboarding',
         order:onboarding.trader,network:'solana:mainnet',effects:{rent,fee:fee.value,capabilityFlags}},valid?[]:['Unverified onboarding effects'])
       if(ticket)approval={review:ticket,owner,wire,validUntil:expires,market:'Phoenix onboarding',order:onboarding.trader,
         messageId:digest,submission:'venue',leg:'phoenix-onboarding'}
     }
     return {sequence,details,blocker,capabilityFlags,registrationReview,approval,lastValidBlockHeight:hash.lastValidBlockHeight,fee}
   })
   return Response.json(result,{headers:{'cache-control':'no-store'}})
 }catch(e){return Response.json({error:String(e instanceof Error?e.message:e).replace(/https?:\/\/\S+/g,'[upstream]')},{status:400})}
}
