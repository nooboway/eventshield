import {PublicKey,VersionedTransaction} from '@solana/web3.js'
import type {Build} from '../venues/jupiter'
export interface BuyTerms { owner:string;marketId:string;isYes:boolean;deposit:bigint;budget:bigint }
const usdc='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export function compareBuyTerms(build:Build,terms:BuyTerms,height:number){
 const tx=VersionedTransaction.deserialize(Buffer.from(build.transaction!,'base64'))
 const meta=build.txMeta as Record<string,unknown>|undefined
 const order=build.order as Record<string,unknown>|undefined
 const unsigned=(value:unknown)=>typeof value==='string'&&/^\d+$/.test(value)?BigInt(value):null
 const expiry=unsigned(String(meta?.lastValidBlockHeight))
 const reasons:string[]=[]
 if(!expiry||BigInt(height)>expiry||meta?.blockhash!==tx.message.recentBlockhash)reasons.push('Transaction validity mismatch')
 if(order?.marketId!==terms.marketId||order?.isYes!==terms.isYes||order?.isBuy!==true)reasons.push('Order side or market unverified')
 const routed=Boolean(build.execution&&order?.orderAtaPubkey)
 if(!routed&&(order?.ownerPubkey!==terms.owner||order?.depositMint!==usdc||unsigned(order?.depositAmount)!==terms.deposit||terms.deposit>terms.budget))reasons.push('Deposit, mint, wallet or budget mismatch')
 const required=tx.message.staticAccountKeys.slice(0,tx.message.header.numRequiredSignatures).map(String)
 const declared=order?.requiredSigners
 if(!routed&&(!Array.isArray(declared)||required.some(s=>!declared.includes(s))||required.length!==declared.length))reasons.push('Signer metadata mismatch')
 const contracts=unsigned(order?.contractsMicro)
 if(!contracts||contracts<=0n)reasons.push('Exact acquisition quantity unavailable')
 for(const id of ['orderPubkey','positionPubkey']){
   try{new PublicKey(String(order?.[id]))}catch{reasons.push('Invalid '+id)}
 }
 return {reasons,contractsMicro:contracts?.toString()??null,depositMicro:terms.deposit.toString(),order:order?.orderPubkey,position:order?.positionPubkey,lastValidBlockHeight:expiry?.toString()}
}
