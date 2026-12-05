import {expect,it,vi} from 'vitest'
import {createHash,createPrivateKey,sign as edSign} from 'node:crypto'
import type {Adapter,SignerWalletAdapter} from '@solana/wallet-adapter-base'
import {Keypair,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import {authorizeIntent,type ApprovedIntent,type SigningPorts} from '../product/signing'
import {adapterCapability,adapterToExecutionWallet} from './wallet-adapter-bridge'

function ed25519Sign(kp:Keypair,message:Uint8Array){
  const key=createPrivateKey({
    key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),kp.secretKey.slice(0,32)]),
    format:'der',
    type:'pkcs8',
  })
  return Uint8Array.from(edSign(null,message,key))
}

function makeAdapter(kp:Keypair,versions:Set<'legacy'|0>|null=new Set(['legacy',0]),withSign=true){
  const base={
    name:'Phantom',
    icon:'data:image/svg+xml;base64,',
    publicKey:kp.publicKey,
    supportedTransactionVersions:versions,
  } as unknown as Adapter
  if(withSign){
    ;(base as unknown as SignerWalletAdapter).signTransaction=vi.fn(async(tx:VersionedTransaction)=>{
      const signed=VersionedTransaction.deserialize(tx.serialize())
      signed.signatures[0]=ed25519Sign(kp,signed.message.serialize())
      return signed
    }) as unknown as SignerWalletAdapter['signTransaction']
  }
  return base
}

it('detects v0 signing capability versus read-only legacy/non-signing adapters',()=>{
  const kp=Keypair.generate()
  expect(adapterCapability(null,null)).toBe('none')
  expect(adapterCapability(makeAdapter(kp,new Set(['legacy',0]),true),kp.publicKey)).toBe('sign-transaction')
  expect(adapterCapability(makeAdapter(kp,new Set(['legacy']),true),kp.publicKey)).toBe('read-only')
  expect(adapterCapability(makeAdapter(kp,null,true),kp.publicKey)).toBe('read-only')
  expect(adapterCapability(makeAdapter(kp,new Set(['legacy',0]),false),kp.publicKey)).toBe('read-only')
})

it('bridges Wallet Adapter v0 signing into authorizeIntent while preserving pre-existing signatures',async()=>{
  const ownerKp=Keypair.generate()
  const jupiterKp=Keypair.generate()
  const msg=new TransactionMessage({
    payerKey:ownerKp.publicKey,
    recentBlockhash:Keypair.generate().publicKey.toBase58(),
    instructions:[new TransactionInstruction({
      programId:Keypair.generate().publicKey,
      keys:[{pubkey:jupiterKp.publicKey,isSigner:true,isWritable:false}],
      data:Buffer.alloc(0),
    })],
  }).compileToV0Message()
  const tx=new VersionedTransaction(msg)
  const jupiterSig=ed25519Sign(jupiterKp,msg.serialize())
  tx.signatures[1]=jupiterSig

  const adapter=makeAdapter(ownerKp,new Set(['legacy',0]),true)
  const wallet=adapterToExecutionWallet(adapter,ownerKp.publicKey)!
  const intent:ApprovedIntent={
    owner:ownerKp.publicKey.toBase58(),
    market:'POLY-TEST',
    order:'order-test',
    wire:tx.serialize(),
    validUntil:Date.now()+60_000,
    submission:'venue',
    messageId:createHash('sha256').update(msg.serialize()).digest('hex'),
  }
  const states:string[]=[]
  const submitted:Uint8Array[]=[]
  const ports:SigningPorts={
    authorized:async()=>true,
    persist:(_,state)=>{states.push(state)},
    submit:async(_,wire)=>{
      submitted.push(wire)
      return VersionedTransaction.deserialize(wire).signatures[0]
    },
  }

  await authorizeIntent(wallet,intent,ports)
  expect(states).toEqual(['intent','signed','submitted'])
  expect(VersionedTransaction.deserialize(submitted[0]).signatures[1]).toEqual(jupiterSig)
})

it('rejects legacy-only Wallet Adapter for v0 transactions without invoking signTransaction',async()=>{
  const ownerKp=Keypair.generate()
  const msg=new TransactionMessage({
    payerKey:ownerKp.publicKey,
    recentBlockhash:Keypair.generate().publicKey.toBase58(),
    instructions:[],
  }).compileToV0Message()
  const tx=new VersionedTransaction(msg)
  const adapter=makeAdapter(ownerKp,new Set(['legacy']),true)
  const wallet=adapterToExecutionWallet(adapter,ownerKp.publicKey)!
  const intent:ApprovedIntent={
    owner:ownerKp.publicKey.toBase58(),
    market:'POLY-TEST',
    order:'order-test',
    wire:tx.serialize(),
    validUntil:Date.now()+60_000,
    submission:'venue',
    messageId:createHash('sha256').update(msg.serialize()).digest('hex'),
  }
  const ports:SigningPorts={
    authorized:async()=>true,
    persist:vi.fn(),
    submit:vi.fn(),
  }
  await expect(authorizeIntent(wallet,intent,ports)).rejects.toThrow('compatible')
  expect((adapter as SignerWalletAdapter).signTransaction).not.toHaveBeenCalled()
  expect(ports.submit).not.toHaveBeenCalled()
})
