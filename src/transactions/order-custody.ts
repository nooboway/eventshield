import {PublicKey} from '@solana/web3.js'
import type {inspectForReview} from './review'
const tokenProgram=new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const associatedProgram=new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
const jupUsd=new PublicKey('JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD')

export function inspectOrderCustody(review:Awaited<ReturnType<typeof inspectForReview>>,order:Record<string,unknown>){
 const orderKey=new PublicKey(String(order.orderPubkey)),ata=new PublicKey(String(order.orderAtaPubkey))
 const [derived]=PublicKey.findProgramAddressSync([orderKey.toBuffer(),tokenProgram.toBuffer(),jupUsd.toBuffer()],associatedProgram)
 const orderEffect=review.effects.find(e=>e.address===orderKey.toBase58())
 const account=review.effects.find(e=>e.address===ata.toBase58())
 const bytes=Buffer.from(account?.afterData??'','base64')
 const credit=bytes.length===165&&account?.beforeData===null?bytes.readBigUInt64LE(64):null
 const program=orderEffect?.afterProgram
 const configured=(process.env.JUPITER_VERIFIED_PREDICTION_PROGRAMS??'').split(',').map(p=>p.trim()).filter(Boolean)
 const reasons:string[]=[]
 if(!program||!configured.includes(program))reasons.push('Prediction program has no configured independent verification')
 if(!ata.equals(derived)||account?.afterProgram!==tokenProgram.toBase58()||bytes.length!==165||
   !bytes.subarray(0,32).equals(jupUsd.toBuffer())||!bytes.subarray(32,64).equals(orderKey.toBuffer()))reasons.push('Order custody ATA, mint or authority mismatch')
 if(credit===null||credit.toString()!==String(order.orderCostUsd))reasons.push('Order-associated credit differs from quoted order cost')
 if(!review.instructions.some(ix=>ix.program===program&&ix.accounts.includes(orderKey.toBase58())&&ix.accounts.includes(ata.toBase58())))reasons.push('Custody is not linked to the prediction instruction')
 // The observed account relationship alone cannot authenticate the order data.
 reasons.push('Order account layout and complete routing economics require verification')
 return {program,canonicalAta:derived.toBase58(),creditMicro:credit?.toString()??null,reasons}
}
