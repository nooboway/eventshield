import {expect,it,vi} from 'vitest'
import {Keypair,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import {createPrivateKey,createHash,sign} from 'node:crypto'
import {authorizeIntent,type ApprovedIntent,type SigningPorts} from './signing'
import type {Wallet} from '@wallet-standard/base'

function fixture(delegated=false){
 const kp=Keypair.generate(), owner=kp.publicKey.toBase58()
 const msg=new TransactionMessage({payerKey:kp.publicKey,recentBlockhash:Keypair.generate().publicKey.toBase58(),instructions:delegated?[new TransactionInstruction({programId:Keypair.generate().publicKey,keys:[{pubkey:Keypair.generate().publicKey,isSigner:true,isWritable:false}],data:Buffer.alloc(0)})]:[]}).compileToV0Message()
 const tx=new VersionedTransaction(msg)
 const intent:ApprovedIntent={owner,market:'fixture',order:'fixture',wire:tx.serialize(),validUntil:Date.now()+5000,submission:'rpc',messageId:createHash('sha256').update(msg.serialize()).digest('hex')}
 const signer=vi.fn(async()=>{
   const key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),kp.secretKey.slice(0,32)]),format:'der',type:'pkcs8'})
   tx.signatures[0]=sign(null,msg.serialize(),key)
   return [{signedTransaction:tx.serialize()}]
 })
 const wallet={accounts:[{address:owner,chains:['solana:mainnet'],features:['solana:signTransaction']}],features:{'solana:signTransaction':{supportedTransactionVersions:[0],signTransaction:signer}}} as unknown as Wallet
 const states:string[]=[]
 const ports:SigningPorts={authorized:async()=>true,persist:(_,s)=>{states.push(s)},submit:vi.fn(async()=>{expect(states).toEqual(['intent','signed']);return tx.signatures[0]})}
 return {wallet,intent,ports,states,signer}
}
it('records signed identity before isolated submission',async()=>{
 const f=fixture(); await authorizeIntent(f.wallet,f.intent,f.ports)
 expect(f.states).toEqual(['intent','signed','submitted'])
})
it('never invokes signing when authority denies or approved message differs',async()=>{
 const f=fixture(); f.ports.authorized=async()=>false
 await expect(authorizeIntent(f.wallet,f.intent,f.ports)).rejects.toThrow('unavailable')
 f.intent.messageId='different'
 await expect(authorizeIntent(f.wallet,f.intent,f.ports)).rejects.toThrow('message changed')
 expect(f.signer).not.toHaveBeenCalled()
})
it('prebroadcast storage failure prevents transport',async()=>{
 const f=fixture(); f.ports.persist=(_,s)=>{if(s==='signed')throw Error('quota')}
 await expect(authorizeIntent(f.wallet,f.intent,f.ports)).rejects.toThrow('quota')
 expect(f.ports.submit).not.toHaveBeenCalled()
})
it('limits sign-and-send to RPC, records intent first, and retains unknown outcomes',async()=>{
 const f=fixture(), account=f.wallet.accounts[0]
 const fallback=vi.fn(async()=>{expect(f.states).toEqual(['intent']);throw Error('No signature returned')})
 const wallet={accounts:[{...account,features:['solana:signAndSendTransaction']}],features:{'solana:signAndSendTransaction':{supportedTransactionVersions:[0],signAndSendTransaction:fallback}}} as unknown as Wallet
 await expect(authorizeIntent(wallet,{...f.intent,submission:'venue'},f.ports)).rejects.toThrow('compatible')
 expect(fallback).not.toHaveBeenCalled();f.states.length=0
 await expect(authorizeIntent(wallet,f.intent,f.ports)).rejects.toThrow('No signature')
 expect(f.states).toEqual(['intent','unknown']);expect(f.ports.submit).not.toHaveBeenCalled()
})
it('persists the payer signature of a partial registration before transport and on an unknown response',async()=>{
 const f=fixture(true),persisted:Uint8Array[]=[]
 f.intent.submission='venue'
 f.ports.persist=(_,state,sig)=>{if(state==='signed'||state==='unknown'){expect(sig?.length).toBe(64);persisted.push(sig!)}}
 f.ports.submit=async(_,wire)=>{
  const tx=VersionedTransaction.deserialize(wire)
  expect(tx.signatures[1].every(b=>b===0)).toBe(true)
  expect(persisted[0]).toEqual(tx.signatures[0])
  throw Error('Response unavailable')
 }
 await expect(authorizeIntent(f.wallet,f.intent,f.ports)).rejects.toThrow('Response unavailable')
 expect(persisted).toHaveLength(2);expect(persisted[0]).toEqual(persisted[1])
})
