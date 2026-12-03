import {Connection,PublicKey} from '@solana/web3.js'
import type {inspectForReview} from './review'
type Review=Awaited<ReturnType<typeof inspectForReview>>
const mint='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const token='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
/** Match configured custody to order ownership and a checked transfer in the same invocation. */
export async function escrowForOrder(c:Connection,r:Review,order:string,amount:bigint){
 const allow=(process.env.JUPITER_VERIFIED_ESCROW_AUTHORITIES??'').split(',').map(s=>s.trim()).filter(Boolean)
 for(const address of allow){
   const authority=new PublicKey(address)
   const hex=Buffer.from(authority.toBytes()).toString('hex')
   for(const account of r.tokenEffects){
     if(!account.verified||account.ownerHex!==hex||account.delta!==amount.toString())continue
     for(const group of r.innerInstructions??[]){
       const ix=r.instructions[group.index]
       if(!ix||![order,address,account.address].every(k=>ix.accounts.includes(k)))continue
       const ownership=await c.getMultipleAccountsInfoAndContext([authority,new PublicKey(order),new PublicKey(ix.program)],{commitment:'confirmed',minContextSlot:r.simulationSlot})
       const [custody,orderAccount,program]=ownership.value
       if(!program?.executable||!custody?.owner.equals(new PublicKey(ix.program))||!orderAccount?.owner.equals(custody.owner))continue
       const debits=r.tokenEffects.filter(t=>t.verified&&t.ownerHex===new PublicKey(r.feePayer).toBuffer().toString('hex')&&t.mintHex===account.mintHex&&t.delta===(-amount).toString())
       const transfer=group.instructions.some(inner=>{
         if(!('parsed' in inner)||inner.programId.toBase58()!==token)return false
         const p=inner.parsed
         return debits.length===1&&ix.accounts.includes(debits[0].address)&&p?.info?.source===debits[0].address&&p?.type==='transferChecked'&&p.info?.destination===account.address&&p.info?.mint===mint&&p.info?.authority===r.feePayer&&p.info?.tokenAmount?.amount===amount.toString()
       })
       if(transfer)return address
     }
   }
 }
 return undefined
}

