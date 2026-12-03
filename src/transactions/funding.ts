import {Connection,PublicKey} from '@solana/web3.js'
import type {BuyTerms} from './buy-terms'
const usdc=new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
/** Reserve two additional fee-paying messages plus one standard token account.
 * This is a planning floor. Reprice actual exit instructions before a funded run.
 */
export async function fundingEvidence(c:Connection,t:BuyTerms,fee:number|null,minContextSlot:number){
 const owner=new PublicKey(t.owner)
 const [sol,tokens,rent]=await Promise.all([c.getBalanceAndContext(owner,{commitment:'confirmed',minContextSlot}),
   c.getParsedTokenAccountsByOwner(owner,{mint:usdc},'confirmed'),
   c.getMinimumBalanceForRentExemption(165,'confirmed')])
 const reasons:string[]=[]
 if(tokens.context.slot<minContextSlot)reasons.push('Token funding evidence is stale')
 const total=tokens.value.reduce((sum,row)=>{
   const info=row.account.data.parsed.info
   return info.owner===t.owner&&info.mint===usdc.toBase58()&&info.state==='initialized'?sum+BigInt(info.tokenAmount.amount):sum
 },0n)
 const reserve=fee!==null&&Number.isSafeInteger(fee)&&fee>0?2*fee+rent:null
 if(reserve===null||sol.value<reserve+fee!)reasons.push('Insufficient SOL for quoted fee and estimated exit reserve')
 if(total<t.deposit||t.deposit>t.budget)reasons.push('Insufficient USDC or approved budget')
 return {solLamports:sol.value,usdcMicro:total.toString(),estimatedReserveLamports:reserve,feeLamports:fee,reasons}
}

