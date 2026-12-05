import {type TransactionVersion, VersionedTransaction} from '@solana/web3.js'
import type {Wallet, WalletAccount} from '@wallet-standard/base'

type Input = {account:WalletAccount;chain:'solana:mainnet';transaction:Uint8Array}
type Feature<T> = {supportedTransactionVersions:readonly TransactionVersion[]} & T

export interface ApprovedIntent {
  leg?:string
  association?:{
    strategy?:{qty:string;side:string;budget:string;target:string;days:string;fee:string}
    workflow:'existing'|'open'|'sale'
    subaccount:number|null
    expectedLots:string|null
    position:string
    isYes:boolean
    blockhash:string
    lastValidHeight:number
  }
  owner:string
  market:string
  order:string
  wire:Uint8Array
  validUntil:number
  submission:'rpc'|'venue'
  messageId:string
}

export type ClientApproval = Omit<ApprovedIntent,'wire'> & {wire:string;review:string}

export interface SigningPorts {
  authorized(intent:ApprovedIntent):Promise<boolean>
  persist(intent:ApprovedIntent,state:'intent'|'signed'|'unknown'|'submitted'|'abandoned',signature?:Uint8Array):void
  submit(intent:ApprovedIntent,wire:Uint8Array):Promise<Uint8Array>
}

const equal=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((n,i)=>n===b[i])

export async function verifyApprovedIntent(intent:ApprovedIntent){
  const tx=VersionedTransaction.deserialize(intent.wire)
  const message=tx.message.serialize()
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(message)))
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==intent.messageId)throw Error('Approved message changed')
  const signers=tx.message.staticAccountKeys.slice(0,tx.message.header.numRequiredSignatures)
  if(!signers.some(k=>k.toBase58()===intent.owner))throw Error('Wallet signer missing')
  return {tx,message,signers}
}

export async function verifySignedTransaction(intent:ApprovedIntent,signedWire:Uint8Array){
  const {tx,message,signers}=await verifyApprovedIntent(intent)
  const signed=VersionedTransaction.deserialize(signedWire)
  if(!equal(message,signed.message.serialize()))throw Error('Wallet modified the message')
  let complete=true
  for(const [i,key] of signers.entries()){
    const signature=signed.signatures[i]
    if(!signature||signature.length!==64)throw Error('Invalid required signature')
    if(tx.signatures[i].some(Boolean)&&!equal(tx.signatures[i],signature))throw Error('Wallet changed a pre-existing signature')
    if(intent.submission==='venue'&&key.toBase58()!==intent.owner&&signature.every(b=>b===0)){complete=false;continue}
    const verifier=await crypto.subtle.importKey('raw',new Uint8Array(key.toBytes()),'Ed25519',false,['verify'])
    if(!await crypto.subtle.verify('Ed25519',verifier,new Uint8Array(signature),new Uint8Array(message)))throw Error('Invalid required signature')
  }
  const knownSignature=complete||signers[0].toBase58()===intent.owner?signed.signatures[0]:undefined
  return {signed,knownSignature,complete}
}

export async function completeSignedIntent(
  intent:ApprovedIntent,
  signedWire:Uint8Array,
  ports:SigningPorts,
  recheck?:()=>Promise<void>
){
  const {knownSignature}=await verifySignedTransaction(intent,signedWire)
  ports.persist(intent,'signed',knownSignature)
  if(!await ports.authorized(intent)||Date.now()>=intent.validUntil)throw Error('Execution unavailable or expired')
  if(recheck)await recheck()
  try{
    const signature=await ports.submit(intent,signedWire)
    if(signature.length!==64||signature.every(b=>!b)||knownSignature&&!equal(signature,knownSignature))throw Error('Submission identifier mismatch')
    ports.persist(intent,'submitted',signature)
    return signature
  }catch(error){
    ports.persist(intent,'unknown',knownSignature)
    throw error
  }
}

export async function authorizeIntent(wallet:Wallet,intent:ApprovedIntent,ports:SigningPorts){
  const {tx}=await verifyApprovedIntent(intent)
  const check=async()=>{
    if(!await ports.authorized(intent)||Date.now()>=intent.validUntil)throw Error('Execution unavailable or expired')
    const account=wallet.accounts.find(a=>a.address===intent.owner&&a.chains.includes('solana:mainnet'))
    if(!account)throw Error('Wallet account changed')
    return account
  }
  const account=await check()
  const sign=wallet.features['solana:signTransaction'] as Feature<{signTransaction(input:Input):Promise<{signedTransaction:Uint8Array}[]>}>|undefined
  const send=wallet.features['solana:signAndSendTransaction'] as Feature<{signAndSendTransaction(input:Input):Promise<{signature:Uint8Array}[]>}>|undefined
  const input:Input={account,chain:'solana:mainnet',transaction:intent.wire}
  ports.persist(intent,'intent')
  if(sign?.supportedTransactionVersions.includes(tx.version)&&account.features.includes('solana:signTransaction')){
    const [result]=await sign.signTransaction(input)
    await completeSignedIntent(intent,result.signedTransaction,ports,async()=>{await check()})
    return
  }
  if(intent.submission!=='rpc'||!account.features.includes('solana:signAndSendTransaction')||!send?.supportedTransactionVersions.includes(tx.version))throw Error('No compatible wallet submission capability')
  await check()
  try{
    const [result]=await send.signAndSendTransaction(input)
    if(result.signature.length!==64||result.signature.every(b=>!b))throw Error('Missing submission identifier')
    ports.persist(intent,'submitted',result.signature)
  }catch(error){ports.persist(intent,'unknown');throw error}
}
