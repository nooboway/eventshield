import {createHash, randomUUID,createPublicKey,verify} from 'node:crypto'
import {Connection,VersionedTransaction} from '@solana/web3.js'
import {request} from '../venues/jupiter'
type Approval={owner:string;digest:string;expires:number;lastValidHeight:number;context?:unknown;source:'rpc'|'jupiter'}
const shared=globalThis as typeof globalThis & {eventShieldApprovals?:Map<string,Approval>}
const approvals=shared.eventShieldApprovals??=new Map<string,Approval>()
export function messageDigest(tx:VersionedTransaction){return createHash('sha256').update(tx.message.serialize()).digest('hex')}
export function keepVerifiedApproval(approval:Approval,reasons:readonly string[]){
 if(process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED!=='true'||reasons.length||approval.expires<=Date.now())return null
 for(const [key,value] of approvals)if(value.expires<=Date.now())approvals.delete(key)
 if(approvals.size>=128)throw Error('Execution review queue full')
 const id=randomUUID();approvals.set(id,approval);return id
}
export function currentApproval(id:string){
 const a=approvals.get(id)
 return a&&a.expires>Date.now()&&process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED==='true'?a:null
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
   if(approval.source==='jupiter'&&key.toBase58()!==approval.owner&&sig.every(b=>b===0))continue
   const verifier=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),key.toBuffer()]),format:'der',type:'spki'})
   if(!verify(null,tx.message.serialize(),verifier,sig))throw Error('Required signature failed verification')
 }
 const endpoint=process.env.HELIUS_RPC_URL
 if(!endpoint)throw Error('Submission RPC unavailable')
 const c=new Connection(endpoint,'confirmed')
 if(await c.getBlockHeight('confirmed')>approval.lastValidHeight)throw Error('Blockhash expired')
 if(currentApproval(id)!==approval)throw Error('Execution review no longer current')
 approvals.delete(id)
 if(approval.source==='jupiter'){
   if(approval.context===undefined)throw Error('Missing original execution context')
   const r=await request<{signature?:string}>('/execute','POST',{signedTransaction:wire,context:approval.context})
   if(!r.signature)throw Error('Venue submission outcome unknown')
   return r.signature
 }
 return c.sendRawTransaction(tx.serialize(),{skipPreflight:false,maxRetries:0,preflightCommitment:'confirmed'})
}

