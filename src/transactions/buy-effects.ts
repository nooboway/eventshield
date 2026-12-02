import {PublicKey} from '@solana/web3.js'
import type {BuyTerms} from './buy-terms'
import type {inspectForReview} from './review'
type Review=Awaited<ReturnType<typeof inspectForReview>>
const mintHex=Buffer.from(new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v').toBytes()).toString('hex')
export function inspectBuyEffects(review:Review,terms:BuyTerms,escrowAuthority:string|undefined,expectedNetworkFee:number|null){
 const reasons:string[]=[]
 if(review.simulationError||review.preSlot!==review.simulationSlot)reasons.push('Simulation failed or account snapshots differ in slot')
 if(!review.innerInstructions)reasons.push('CPI instruction evidence unavailable')
 if(review.requiredSigners.length!==1||review.feePayer!==terms.owner)reasons.push('Additional signers or fee payer require verification')
 const ownerHex=Buffer.from(new PublicKey(terms.owner).toBytes()).toString('hex')
 const escrowHex=escrowAuthority?Buffer.from(new PublicKey(escrowAuthority).toBytes()).toString('hex'):null
 let debit=0n,credit=0n
 for(const t of review.tokenEffects){
   if(!t.verified||t.delta==null){reasons.push(t.reason??'Unverified token account change');continue}
   const delta=BigInt(t.delta)
   if(!delta)continue
   if(t.mintHex!==mintHex){reasons.push('Unrelated token movement');continue}
   if(t.ownerHex===ownerHex&&delta<0n)debit-=delta
   else if(t.ownerHex===escrowHex&&delta>0n)credit+=delta
   else reasons.push('Unexpected transfer counterparty')
 }
 if(debit!==terms.deposit||credit!==terms.deposit)reasons.push('Approved USDC escrow deposit unverified')
 for(const e of review.effects){
   if(e.beforeLamports===null||e.afterLamports===null||e.beforeProgram!==e.afterProgram){reasons.push('Account initialization, closure or program change requires verification');continue}
   const expected=e.address===review.feePayer?expectedNetworkFee:0
   if(expected===null||!Number.isSafeInteger(e.beforeLamports)||!Number.isSafeInteger(e.afterLamports)||e.beforeLamports-e.afterLamports!==expected)reasons.push('Unexplained SOL balance change')
 }
 return {reasons:[...new Set(reasons)],walletDebitMicro:debit.toString(),verifiedEscrowCreditMicro:credit.toString()}
}
