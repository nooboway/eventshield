import {afterEach,expect,it,vi} from 'vitest'
import {createHash,createPrivateKey,sign as edSign} from 'node:crypto'
import {Keypair,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import type {ClientApproval} from '../product/signing'
import {recoveryStore} from '../product/receipts'
import {encodeWireBase64,finalizeCrossAppSigning,initiateCrossAppSigning} from './wallet-execution'
import {WalletReturnError,clearMobileSession,commitPreparedConnect,connectUrl,consumeReturn,consumeSignReturn,createPreparedConnect,getPendingConnect,hasPendingConnect,hasPendingSign,loadMobileSession,registerPreparedConnect,signTransactionUrl,type MobileSession} from './wallet-return'

function memoryStorage(){
  const map=new Map<string,string>()
  const storage:Storage={
    get length(){return map.size},
    clear:()=>map.clear(),
    getItem:(k:string)=>map.get(k)??null,
    key:(i:number)=>Array.from(map.keys())[i]??null,
    removeItem:(k:string)=>{map.delete(k)},
    setItem:(k:string,v:string)=>{map.set(k,v)},
  }
  return {map,storage}
}

function ed25519Sign(kp:Keypair,message:Uint8Array){
  const key=createPrivateKey({
    key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),kp.secretKey.slice(0,32)]),
    format:'der',
    type:'pkcs8',
  })
  return Uint8Array.from(edSign(null,message,key))
}

function connectFixture(name:'Phantom'|'Solflare',ownerKp=Keypair.generate()){
  const {map,storage}=memoryStorage()
  vi.stubGlobal('localStorage',storage)
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  vi.stubGlobal('history',{replaceState:vi.fn()})
  const link=new URL(connectUrl(name))
  const callback=new URL(link.searchParams.get('redirect_link')!)
  const walletBox=nacl.box.keyPair()
  const nonce=nacl.randomBytes(24)
  const address=ownerKp.publicKey.toBase58()
  const data=nacl.box(
    new TextEncoder().encode(JSON.stringify({public_key:address,session:'fixture-session'})),
    nonce,
    bs58.decode(link.searchParams.get('dapp_encryption_public_key')!),
    walletBox.secretKey
  )
  callback.searchParams.set(name.toLowerCase()+'_encryption_public_key',bs58.encode(walletBox.publicKey))
  callback.searchParams.set('nonce',bs58.encode(nonce))
  callback.searchParams.set('data',bs58.encode(data))
  vi.stubGlobal('location',callback)
  return {address,callback,link,map,storage,walletBox,ownerKp}
}

function buildPartiallySignedFixture(ownerKp:Keypair,presigned:boolean){
  const coSigner=Keypair.generate()
  const msg=new TransactionMessage({
    payerKey:ownerKp.publicKey,
    recentBlockhash:Keypair.generate().publicKey.toBase58(),
    instructions:[new TransactionInstruction({
      programId:Keypair.generate().publicKey,
      keys:[{pubkey:coSigner.publicKey,isSigner:true,isWritable:false}],
      data:Buffer.alloc(0),
    })],
  }).compileToV0Message()
  const tx=new VersionedTransaction(msg)
  const msgBytes=msg.serialize()
  let preSig:Uint8Array|undefined
  if(presigned){
    preSig=ed25519Sign(coSigner,msgBytes)
    tx.signatures[1]=preSig
  }
  const wire=tx.serialize()
  const approval:ClientApproval={
    owner:ownerKp.publicKey.toBase58(),
    market:'POLY-FIXTURE',
    order:'order-fixture',
    wire:encodeWireBase64(wire),
    validUntil:Date.now()+60_000,
    submission:'venue',
    messageId:createHash('sha256').update(msgBytes).digest('hex'),
    review:'review-token',
  }
  return {tx,wire,msgBytes,approval,coSigner,preSig}
}

function simulateWalletSignCallback(
  signUrlHref:string,
  walletBox:nacl.BoxKeyPair,
  signedTxBytes:Uint8Array
){
  const req=new URL(signUrlHref)
  const dappPub=bs58.decode(req.searchParams.get('dapp_encryption_public_key')!)
  const reqNonce=bs58.decode(req.searchParams.get('nonce')!)
  const reqPayload=bs58.decode(req.searchParams.get('payload')!)
  const decrypted=nacl.box.open(reqPayload,reqNonce,dappPub,walletBox.secretKey)
  expect(decrypted).not.toBeNull()
  const parsed=JSON.parse(new TextDecoder().decode(decrypted!)) as {transaction:string;session:string}
  expect(parsed.session).toBe('fixture-session')
  const callback=new URL(req.searchParams.get('redirect_link')!)
  const respNonce=nacl.randomBytes(24)
  const respData=nacl.box(
    new TextEncoder().encode(JSON.stringify({transaction:bs58.encode(signedTxBytes)})),
    respNonce,
    dappPub,
    walletBox.secretKey
  )
  callback.searchParams.set('nonce',bs58.encode(respNonce))
  callback.searchParams.set('data',bs58.encode(respData))
  return {callback,receivedTxBytes:bs58.decode(parsed.transaction)}
}

afterEach(()=>vi.unstubAllGlobals())

it.each(['Phantom','Solflare'] as const)('consumes a %s encrypted account callback once and restores session until disconnect',name=>{
  const {link,address}=connectFixture(name)
  expect(link.pathname).toBe('/ul/v1/connect')
  const session=consumeReturn()
  expect(session?.name).toBe(name)
  expect(session?.address).toBe(address)
  expect(loadMobileSession()?.address).toBe(address)
  expect(()=>consumeReturn()).toThrow('expired')
  clearMobileSession()
  expect(loadMobileSession()).toBeNull()
})

it('rejects a tampered payload, unrelated callback and cancellation on connect',()=>{
  let f=connectFixture('Solflare')
  f.callback.searchParams.set('wallet_return','other')
  expect(()=>consumeReturn()).toThrow('expired')

  f=connectFixture('Phantom')
  f.callback.searchParams.set('data','1111')
  expect(()=>consumeReturn()).toThrow('verify')

  f=connectFixture('Solflare')
  f.callback.searchParams.set('errorCode','4001')
  expect(()=>consumeReturn()).toThrow('cancelled')
})

it.each(['Phantom','Solflare'] as const)('completes %s cross-app signing preserving pre-existing Jupiter signatures and receipts',async name=>{
  const f=connectFixture(name)
  const session=consumeReturn()!
  const {tx,approval,msgBytes,preSig}=buildPartiallySignedFixture(f.ownerKp,true)
  const store=recoveryStore(f.storage)
  const states:string[]=[]
  const submittedWires:Uint8Array[]=[]

  const ports={
    authorized:async()=>true,
    persist:(intent:Parameters<typeof store.persist>[0],state:Parameters<typeof store.persist>[1],sig?:Uint8Array)=>{
      states.push(state)
      store.persist(intent,state,sig)
    },
    submit:vi.fn(async(_:unknown,wire:Uint8Array)=>{
      submittedWires.push(wire)
      return VersionedTransaction.deserialize(wire).signatures[0]
    }),
  }

  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  const {url}=await initiateCrossAppSigning(session,approval,ports)
  expect(new URL(url).pathname).toBe('/ul/v1/signTransaction')
  expect(states).toEqual(['intent'])

  // Wallet signs the exact v0 transaction without touching Jupiter's pre-signature
  const signedTx=VersionedTransaction.deserialize(tx.serialize())
  signedTx.signatures[0]=ed25519Sign(f.ownerKp,msgBytes)
  const {callback,receivedTxBytes}=simulateWalletSignCallback(url,f.walletBox,signedTx.serialize())
  expect(VersionedTransaction.deserialize(receivedTxBytes).signatures[1]).toEqual(preSig)

  vi.stubGlobal('location',callback)
  const completed=await finalizeCrossAppSigning(loadMobileSession(),()=>ports)
  expect(completed?.signature).toEqual(signedTx.signatures[0])
  expect(states).toEqual(['intent','signed','submitted'])
  expect(VersionedTransaction.deserialize(submittedWires[0]).signatures[1]).toEqual(preSig)
  expect(store.list(f.address)[0].state).toBe('submitted')

  // Replaying the exact same callback must fail
  expect(()=>consumeSignReturn(loadMobileSession())).toThrow('expired')
})

it('rejects modified message, altered pre-signature, invalid signature, account switch, expiry and cancellation on cross-app sign',async()=>{
  const f=connectFixture('Phantom')
  const session=consumeReturn()!
  const {tx,approval,msgBytes}=buildPartiallySignedFixture(f.ownerKp,true)
  const makePorts=()=>({
    authorized:async()=>true,
    persist:vi.fn(),
    submit:vi.fn(async()=>new Uint8Array(64).fill(1)),
  })

  // 1. User cancellation
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  let req=signTransactionUrl(session,approval,tx.serialize())
  let cb=new URL(new URL(req.url).searchParams.get('redirect_link')!)
  cb.searchParams.set('errorCode','4001')
  vi.stubGlobal('location',cb)
  expect(()=>consumeSignReturn(session)).toThrow('cancelled')

  // 2. Account switch invalidation
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  req=signTransactionUrl(session,approval,tx.serialize())
  const validSigned=VersionedTransaction.deserialize(tx.serialize())
  validSigned.signatures[0]=ed25519Sign(f.ownerKp,msgBytes)
  cb=simulateWalletSignCallback(req.url,f.walletBox,validSigned.serialize()).callback
  vi.stubGlobal('location',cb)
  const switchedSession:MobileSession={...session,address:Keypair.generate().publicKey.toBase58()}
  expect(()=>consumeSignReturn(switchedSession)).toThrow('account changed')

  // 3. Modified transaction message rejected before submission
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  req=signTransactionUrl(session,approval,tx.serialize())
  const alteredMsg=new TransactionMessage({
    payerKey:f.ownerKp.publicKey,
    recentBlockhash:Keypair.generate().publicKey.toBase58(),
    instructions:[],
  }).compileToV0Message()
  const alteredTx=new VersionedTransaction(alteredMsg)
  alteredTx.signatures[0]=ed25519Sign(f.ownerKp,alteredMsg.serialize())
  cb=simulateWalletSignCallback(req.url,f.walletBox,alteredTx.serialize()).callback
  vi.stubGlobal('location',cb)
  const p1=makePorts()
  await expect(finalizeCrossAppSigning(session,()=>p1)).rejects.toThrow('modified the message')
  expect(p1.submit).not.toHaveBeenCalled()

  // 4. Altered pre-existing signature rejected before submission
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  req=signTransactionUrl(session,approval,tx.serialize())
  const badPre=VersionedTransaction.deserialize(validSigned.serialize())
  badPre.signatures[1]=new Uint8Array(64).fill(7)
  cb=simulateWalletSignCallback(req.url,f.walletBox,badPre.serialize()).callback
  vi.stubGlobal('location',cb)
  const p2=makePorts()
  await expect(finalizeCrossAppSigning(session,()=>p2)).rejects.toThrow('pre-existing signature')
  expect(p2.submit).not.toHaveBeenCalled()

  // 5. Invalid user signature rejected before submission
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  req=signTransactionUrl(session,approval,tx.serialize())
  const badSig=VersionedTransaction.deserialize(tx.serialize())
  badSig.signatures[0]=new Uint8Array(64).fill(9)
  cb=simulateWalletSignCallback(req.url,f.walletBox,badSig.serialize()).callback
  vi.stubGlobal('location',cb)
  const p3=makePorts()
  await expect(finalizeCrossAppSigning(session,()=>p3)).rejects.toThrow('Invalid required signature')
  expect(p3.submit).not.toHaveBeenCalled()

  // 6. Expired approval rejected at initiation
  const expiredApproval:ClientApproval={...approval,validUntil:Date.now()-1000}
  expect(()=>signTransactionUrl(session,expiredApproval,tx.serialize())).toThrow('expired')
})

it('blocks cross-app signing when execution authority denies authorization',async()=>{
  const f=connectFixture('Solflare')
  const session=consumeReturn()!
  const {approval}=buildPartiallySignedFixture(f.ownerKp,false)
  const ports={authorized:async()=>false,persist:vi.fn(),submit:vi.fn()}
  await expect(initiateCrossAppSigning(session,approval,ports)).rejects.toThrow('unavailable')
  expect(ports.persist).not.toHaveBeenCalled()
})

it('classifies connect callbacks arriving in a different browser context gracefully without corrupting state',()=>{
  // Browser A (e.g. Safari) initiates cross-app connect
  const safari=connectFixture('Phantom')
  expect(hasPendingConnect()).toBe(true)

  // Browser B (e.g. iOS default browser Chrome) receives the HTTPS callback with empty localStorage
  const chromeStorage=memoryStorage()
  vi.stubGlobal('localStorage',chromeStorage.storage)
  vi.stubGlobal('location',safari.callback)
  const replaceState=vi.fn()
  vi.stubGlobal('history',{replaceState})

  let caught:unknown
  try{consumeReturn()}catch(e){caught=e}
  expect(caught).toBeInstanceOf(WalletReturnError)
  expect((caught as WalletReturnError).code).toBe('cross_browser_context')
  expect((caught as WalletReturnError).message).toMatch(/another browser/i)
  expect(replaceState).toHaveBeenCalled()
  expect(loadMobileSession()).toBeNull()

  // Browser A's pending state was untouched and still detectable if the user switches back
  vi.stubGlobal('localStorage',safari.storage)
  expect(hasPendingConnect()).toBe(true)
})

it('classifies sign callbacks arriving in a different browser context gracefully and never submits',async()=>{
  // Browser A (e.g. Safari) connects and initiates signing
  const safari=connectFixture('Solflare')
  const session=consumeReturn()!
  const {tx,approval,msgBytes}=buildPartiallySignedFixture(safari.ownerKp,true)
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
  const req=signTransactionUrl(session,approval,tx.serialize())
  expect(hasPendingSign()).toBe(true)

  const signedTx=VersionedTransaction.deserialize(tx.serialize())
  signedTx.signatures[0]=ed25519Sign(safari.ownerKp,msgBytes)
  const {callback}=simulateWalletSignCallback(req.url,safari.walletBox,signedTx.serialize())

  // Browser B (e.g. iOS default browser Chrome) receives the signed callback with no pending state
  const chromeStorage=memoryStorage()
  vi.stubGlobal('localStorage',chromeStorage.storage)
  vi.stubGlobal('location',callback)
  const submit=vi.fn()
  const persist=vi.fn()

  let caught:unknown
  try{
    await finalizeCrossAppSigning(loadMobileSession(),()=>({authorized:async()=>true,persist,submit}))
  }catch(e){caught=e}

  expect(caught).toBeInstanceOf(WalletReturnError)
  expect((caught as WalletReturnError).code).toBe('cross_browser_context')
  expect((caught as WalletReturnError).message).toMatch(/No transaction was submitted/i)
  expect(submit).not.toHaveBeenCalled()
  expect(persist).not.toHaveBeenCalled()

  // Browser A's pending sign state remains detectable
  vi.stubGlobal('localStorage',safari.storage)
  expect(hasPendingSign()).toBe(true)
})

it.each([
  ['Phantom','https://phantom.com/ul/v1/connect'],
  ['Solflare','https://solflare.com/ul/v1/connect'],
] as const)('constructs valid %s universal link and commits pending state synchronously on click',async(name,expectedBase)=>{
  const {storage}=memoryStorage()
  vi.stubGlobal('localStorage',storage)
  vi.stubGlobal('location',new URL('https://eventshield-step1.vercel.app/#portfolio'))

  const prepared=createPreparedConnect(name)
  // Creating links for modal render must not prematurely write pending state
  expect(getPendingConnect()).toBeNull()

  const u=new URL(prepared.url)
  expect(u.origin+u.pathname).toBe(expectedBase)
  expect(u.searchParams.get('app_url')).toBe('https://eventshield-step1.vercel.app')
  expect(u.searchParams.get('cluster')).toBe('mainnet-beta')
  expect(bs58.decode(u.searchParams.get('dapp_encryption_public_key')!).length).toBe(32)
  const redirect=new URL(u.searchParams.get('redirect_link')!)
  expect(redirect.origin+redirect.pathname).toBe('https://eventshield-step1.vercel.app/wallet-callback')
  expect(redirect.searchParams.get('wallet_return')).toBe(prepared.pending.state)
  expect(redirect.searchParams.get('wallet')).toBe(name)

  // Background relay pre-registration preserves exact URL and marks registered=true
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({registered:true}),{status:200})) as unknown as typeof fetch
  const registered=await registerPreparedConnect(prepared,fetcher)
  expect(registered.registered).toBe(true)
  expect(registered.url).toBe(prepared.url)

  // Synchronous click commit writes pending state immediately without awaiting network
  const committed=commitPreparedConnect(registered)
  expect(committed.relayed).toBe(true)
  expect(getPendingConnect()?.state).toBe(prepared.pending.state)
})
