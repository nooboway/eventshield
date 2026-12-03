import {inspectOrderCustody} from '../src/transactions/order-custody'
import {inspectSignatures} from '../src/transactions/signatures'
import {PublicKey,TransactionMessage,VersionedTransaction,ComputeBudgetProgram} from '@solana/web3.js'
import {readRpc,rpcProviders} from '../src/rpc/read'
import {phoenix} from '../src/venues/phoenix'
import {jupiter,request} from '../src/venues/jupiter'
import {compileMany} from '../src/transactions/inspect'
import {inspectForReview} from '../src/transactions/review'
const owner=new PublicKey('4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a')
const mint=new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
async function check(label:string,fn:()=>Promise<unknown>){
 try{const result=await fn();console.log(JSON.stringify({label,result},(_,v)=>typeof v==='bigint'?v.toString():v))}
 catch(e){console.log(JSON.stringify({label,error:String(e instanceof Error?e.message:e).replace(/https?:\/\/[^\s"']+/g,'[endpoint]').replace(/\b(api[-_ ]?key|token|secret)\s*[:=]\s*[^\s,}]+/gi,'$1=[redacted]')}))}
}
async function main(){
 if([process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED,process.env.NEXT_PUBLIC_LIVE_EXECUTION_ENABLED].includes('true'))throw Error('Disable both execution flags')
 const audit=(r:{provider:string;status:number})=>console.log(JSON.stringify({provider:r.provider,http:r.status}))
 const ph=phoenix()
 for(const label of ['helius-configured','orbitflare-configured','fallback-configured']){
 if(!rpcProviders().some(([name])=>name===label)){console.log(JSON.stringify({label,configured:false}));continue}
 await check(label+' wallet and simulation',()=>readRpc(async c=>{
  const block=await c.getLatestBlockhash()
  const msg=new TransactionMessage({payerKey:owner,recentBlockhash:block.blockhash,instructions:[ComputeBudgetProgram.setComputeUnitLimit({units:5000})]}).compileToV0Message()
  const tx=new VersionedTransaction(msg)
  const checks=await Promise.allSettled([
   c.getSlot(),c.getBalanceAndContext(owner),c.getParsedTokenAccountsByOwner(owner,{mint}),c.getAccountInfo(owner),
   c.getFeeForMessage(msg),c.getMinimumBalanceForRentExemption(165),c.getSignatureStatuses(['1'.repeat(64)],{searchTransactionHistory:true}),
   c.simulateTransaction(tx,{sigVerify:false,innerInstructions:true,accounts:{encoding:'base64',addresses:[owner.toBase58()]}})
  ])
  const names=['slot','balance','tokens','account','fee','rent','status','simulation']
  return Object.fromEntries(checks.map((row,i)=>{
   if(row.status==='rejected')return [names[i],{error:'Method failed'}]
   if(i===3)return [names[i],{exists:!!row.value}]
   if(i===7){const r=row.value as Awaited<ReturnType<typeof c.simulateTransaction>>;return [names[i],{slot:r.context.slot,err:r.value.err,inner:r.value.innerInstructions?.length,postAccounts:r.value.accounts?.length}]}
   return [names[i],row.value]
  }))
 },audit,label))
 for(const action of ['register','deposit'] as const)await check(label+' Phoenix '+action,async()=>{
  const register=await ph.register(owner.toBase58())
  const ixs=action==='register'?[register]:[register,...(await ph.deposit(owner.toBase58(),1000000n)).instructions]
  return readRpc(async c=>{const hash=await c.getLatestBlockhash(),r=await inspectForReview(c,compileMany(owner.toBase58(),hash.blockhash,ixs),owner.toBase58())
   return {programs:r.instructions.map(i=>i.program),error:r.simulationError,logs:action==="deposit"?r.simulationLogs:undefined,preSlot:r.preSlot,simulationSlot:r.simulationSlot,inner:r.innerInstructions?.length,accountSizes:r.effects.map(e=>({address:e.address,before:e.beforeData===null?null:Buffer.from(e.beforeData,'base64').length,after:e.afterData===null?null:Buffer.from(e.afterData,'base64').length,beforeLamports:e.beforeLamports,afterLamports:e.afterLamports}))}},audit,label)
 })
 }
 let attempts=0
 await check('controlled read failover',()=>readRpc(async c=>{if(++attempts===1)throw Error('Injected primary operation failure');return {attempts,slot:await c.getSlot()}},audit))
 await check('Phoenix trader',async()=>{const r=await ph.trader(owner.toBase58());return {slot:r.slot,subaccounts:r.snapshot.subaccounts}})
 await check('Phoenix SOL book',async()=>{const b=await ph.book('SOL');return {ask:b.asks[0],slot:b.slot}})
 await check('Jupiter status',()=>request('/trading-status'))
 await check('Jupiter holdings',()=>jupiter.positions(owner.toBase58()))
 await check('funded unsigned Jupiter diagnostic',async()=>{
   const b=await jupiter.buy(owner.toBase58(),'POLY-1339767',true,5000000n)
   if(!b.transaction)return {transactionPresent:false}
   const wire=b.transaction
   const tx=VersionedTransaction.deserialize(Buffer.from(wire,'base64'))
   const results=[]
   for(const [provider] of rpcProviders()){
    try{results.push(await readRpc(async c=>{const r=await inspectForReview(c,wire,owner.toBase58());return {provider,custody:b.order?inspectOrderCustody(r,b.order as Record<string,unknown>):null,error:r.simulationError,lookupTables:r.lookupTables,programs:r.instructions.map(i=>i.program),payer:r.feePayer,signers:r.requiredSigners,preSlot:r.preSlot,simulationSlot:r.simulationSlot,inner:r.innerInstructions?.length,tokenEffects:r.tokenEffects}},undefined,provider))}
    catch{results.push({provider,error:'Inspection unavailable'})}
   }
   return {diagnosticOnly:true,market:'POLY-1339767',transactionPresent:true,version:tx.version,signatures:inspectSignatures(tx),managedContextPresent:b.execution?.context!==undefined,lookupCount:tx.message.addressTableLookups.length,order:b.order,results}
 })
 for(const id of ['POLY-701501','POLY-701496','POLY-1339767'])await check(id,()=>request('/markets/'+id))
}
void main().catch(()=>{console.error('Preflight stopped');process.exitCode=1})





