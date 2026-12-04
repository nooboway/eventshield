import {permitsApproval} from './step1'
import {submitOnboarding} from '../venues/onboarding'
import {submissionRpc} from '../rpc/read'
import {createHash, createPublicKey,verify} from 'node:crypto'
import {Connection,VersionedTransaction} from '@solana/web3.js'
import {executeJupiter} from './jupiter-execution'
import {seal,unseal,type Approval} from './envelope'
const consumed=new Map<string,number>()
export function messageDigest(tx:VersionedTransaction){return createHash('sha256').update(tx.message.serialize()).digest('hex')}
export function keepVerifiedApproval(approval:Approval,reasons:readonly string[]){
 if(process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED!=='true'||reasons.length||!permitsApproval(approval))return null
 return seal(approval)
}
export function currentApproval(id:string){
 for(const [k,t] of consumed)if(t<=Date.now())consumed.delete(k)
 const a=process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED==='true'&&!consumed.has(id)?unseal(id):null
 return a&&permitsApproval(a)?a:null
}
export async function submitReviewed(id:string,wire:string){
 const approval=currentApproval(id)
 if(!approval)throw Error('Execution review expired or already consumed')
 const tx=VersionedTransaction.deserialize(Buffer.from(wire,'base64'))
 if(messageDigest(tx)!==approval.digest)throw Error('Signed message differs from approved review')
 const signers=tx.message.staticAccountKeys.slice(0,tx.message.header.numRequiredSignatures)
 if(!signers.some(s=>s.toBase58()===approval.owner))throw Error('Wallet ownership changed')
 for(const [i,key] of signers.entries()){
   const sig=tx.signatures[i]
   if(approval.source==='phoenix'&&key.toBase58()===approval.delegatedSigner&&sig.every(b=>b===0))continue
   const verifier=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),key.toBuffer()]),format:'der',type:'spki'})
   if(!verify(null,tx.message.serialize(),verifier,sig))throw Error('Required signature failed verification')
 }
 const c=submissionRpc()
 if(await c.getBlockHeight('confirmed')>approval.lastValidHeight)throw Error('Blockhash expired')
 if(!currentApproval(id))throw Error('Execution review no longer current')
 consumed.set(id,approval.expires)
 if(approval.source==='phoenix'){
   if(!approval.context||typeof approval.context!=='object')throw Error('Missing Phoenix context')
   return submitOnboarding(wire,approval.context)
 }
 if(approval.source==='jupiter'){
   return executeJupiter(wire,approval.context)
 }
 return c.sendRawTransaction(tx.serialize(),{skipPreflight:false,maxRetries:0,preflightCommitment:'confirmed'})
}
