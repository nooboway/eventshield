import {Connection,PublicKey,VersionedTransaction} from '@solana/web3.js'
import {keepVerifiedApproval,messageDigest} from './submission'
import type {inspectForReview} from './review'
import type {Build} from '../venues/jupiter'
type Review=Awaited<ReturnType<typeof inspectForReview>>
export async function exitApproval(c:Connection,review:Review,build:Build,owner:string,position:string,action:string,holding:Record<string,unknown>){
 const reasons:string[]=[],tx=VersionedTransaction.deserialize(Buffer.from(build.transaction!,'base64')),meta=build.txMeta as Record<string,unknown>|undefined
 const lastValidHeight=Number(meta?.lastValidBlockHeight)
 if(meta?.blockhash!==tx.message.recentBlockhash||!Number.isSafeInteger(lastValidHeight)||await c.getBlockHeight('confirmed')>lastValidHeight)reasons.push('Exit validity unavailable')
 const qty=String(holding.contractsMicro),price=action==='claim'?'1000000':String(holding.sellPriceUsd)
 const minimum=/^\d+$/.test(qty)&&/^\d+$/.test(price)?BigInt(qty)*BigInt(price)/1000000n:0n
 const allow=(process.env.JUPITER_VERIFIED_ESCROW_AUTHORITIES??'').split(',').map(x=>x.trim()).filter(Boolean)
 const mint=new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'),hex=(p:string)=>new PublicKey(p).toBuffer().toString('hex')
 let proceeds=0n,escrowPaid=0n
 const state=await c.getAccountInfo(new PublicKey(position),'confirmed')
 const applicable=state&&review.instructions.filter(ix=>ix.program===state.owner.toBase58()&&ix.accounts.includes(position))
 for(const t of review.tokenEffects){
   if(!t.verified||t.delta==null){reasons.push('Exit token authority or layout changed');continue}
   const d=BigInt(t.delta)
   if(!d)continue
   if(t.mintHex!==mint.toBuffer().toString('hex')||!applicable?.some(ix=>ix.accounts.includes(t.address))){reasons.push('Unrelated exit token movement');continue}
   if(t.ownerHex===hex(owner)&&d>0n)proceeds+=d
   else if(allow.some(a=>hex(a)===t.ownerHex)&&d<0n)escrowPaid-=d
   else reasons.push('Unverified exit counterparty')
 }
 const fee=(await c.getFeeForMessage(tx.message,'confirmed')).value
 if(review.effects.some(e=>e.beforeLamports===null||e.afterLamports===null||e.beforeProgram!==e.afterProgram||e.beforeLamports-e.afterLamports!==(e.address===owner?fee:0)))reasons.push('Exit account closure, fee or SOL movement requires review')
 if(review.simulationError||review.preSlot!==review.simulationSlot||!review.innerInstructions||review.requiredSigners.join()!==owner||review.feePayer!==owner||!minimum||proceeds<minimum||proceeds!==escrowPaid)reasons.push('Exit proceeds, signer or simulation unverified')
 const digest=messageDigest(tx),expires=Date.now()+10000,source=build.execution?.context===undefined?'rpc':'jupiter'
 const ticket=keepVerifiedApproval({digest,expires,owner,network:'solana:mainnet',source,venue:'jupiter',intent:action,order:position,lastValidHeight,context:build.execution?.context,effects:{position,contractsMicro:qty,minimumMicro:minimum.toString(),proceedsMicro:proceeds.toString(),fee}},reasons)
 const approval=ticket?{owner,market:String(holding.marketId),order:position,wire:build.transaction,validUntil:expires,submission:source==='rpc'?'rpc':'venue',messageId:digest,review:ticket,leg:action+'/'+position}:null
 return {approval,reasons,proceedsMicro:proceeds.toString()}
}
