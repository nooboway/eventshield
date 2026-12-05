import {afterEach,expect,it,vi} from 'vitest'
import {createHash,createPrivateKey,sign as edSign} from 'node:crypto'
import {Keypair,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import type {ClientApproval} from '../product/signing'
import {recoveryStore} from '../product/receipts'
import {encodeWireBase64,finalizeRelayedCrossAppSigning,initiateCrossAppSigning} from '../app/wallet-execution'
import {claimRelayedConnect,loadMobileSession,prepareConnectRedirect} from '../app/wallet-return'
import {
  checkRelayRateLimit,
  claimRelayCallback,
  createMemoryRelayBackend,
  depositRelayCallback,
  registerRelayRequest,
  sha256Hex,
} from './relay-store'

function memoryStorage():Storage{
  const map=new Map<string,string>()
  return {
    get length(){return map.size},
    clear:()=>map.clear(),
    getItem:(k:string)=>map.get(k)??null,
    key:(i:number)=>Array.from(map.keys())[i]??null,
    removeItem:(k:string)=>{map.delete(k)},
    setItem:(k:string,v:string)=>{map.set(k,v)},
  }
}

function ed25519Sign(kp:Keypair,message:Uint8Array){
  const key=createPrivateKey({
    key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),kp.secretKey.slice(0,32)]),
    format:'der',
    type:'pkcs8',
  })
  return Uint8Array.from(edSign(null,message,key))
}

function createRelayFetcher(backend=createMemoryRelayBackend(),origin='https://fixture.example'){
  return vi.fn(async(_url:string|URL|Request,init?:RequestInit)=>{
    const body=JSON.parse(String(init?.body??'{}')) as Record<string,unknown>
    if(body.action==='register'){
      const r=await registerRelayRequest({requestId:body.requestId,claimHash:body.claimHash,kind:body.kind,wallet:body.wallet,origin},backend)
      return new Response(JSON.stringify(r.ok?{registered:true,expiresAt:r.expiresAt}:{error:r.error}),{status:r.ok?200:r.status})
    }
    if(body.action==='deposit'){
      const r=await depositRelayCallback({requestId:body.requestId,origin,payload:body},backend)
      return new Response(JSON.stringify(r.ok?{deposited:true,kind:r.kind,wallet:r.wallet}:{error:r.error}),{status:r.ok?200:r.status})
    }
    if(body.action==='claim'){
      const r=await claimRelayCallback({requestId:body.requestId,claimToken:body.claimToken,origin},backend)
      if(!r.ok)return new Response(JSON.stringify({error:r.error}),{status:r.status})
      if(r.status==='pending')return new Response(JSON.stringify({status:'pending'}),{status:202})
      return new Response(JSON.stringify({status:'ready',kind:r.kind,wallet:r.wallet,callback:r.callback}),{status:200})
    }
    return new Response(JSON.stringify({error:'bad'}),{status:400})
  }) as unknown as typeof fetch
}

afterEach(()=>vi.unstubAllGlobals())

it('enforces unpredictable IDs, origin/session binding, atomic one-time consumption, and rate limits',async()=>{
  const backend=createMemoryRelayBackend()
  const requestId=bs58.encode(nacl.randomBytes(32))
  const claimToken=bs58.encode(nacl.randomBytes(32))
  const claimHash=sha256Hex(claimToken)
  const origin='https://eventshield.example'

  // Weak requestId rejected
  const bad=await registerRelayRequest({requestId:'short',claimHash,kind:'connect',wallet:'Phantom',origin},backend)
  expect(bad.ok).toBe(false)

  // Valid register succeeds once; duplicate fails 409
  const reg=await registerRelayRequest({requestId,claimHash,kind:'connect',wallet:'Phantom',origin},backend)
  expect(reg.ok).toBe(true)
  const dup=await registerRelayRequest({requestId,claimHash,kind:'connect',wallet:'Phantom',origin},backend)
  expect(dup).toMatchObject({ok:false,status:409})

  // Claim before deposit returns pending
  const pending=await claimRelayCallback({requestId,claimToken,origin},backend)
  expect(pending).toEqual({ok:true,status:'pending'})

  // Wrong origin deposit rejected
  const badOrigin=await depositRelayCallback({
    requestId,
    origin:'https://evil.example',
    payload:{nonce:bs58.encode(nacl.randomBytes(24)),data:bs58.encode(nacl.randomBytes(40))},
  },backend)
  expect(badOrigin).toMatchObject({ok:false,status:403})

  // Valid deposit succeeds once; duplicate fails 409
  const nonce=bs58.encode(nacl.randomBytes(24))
  const data=bs58.encode(nacl.randomBytes(40))
  const dep=await depositRelayCallback({requestId,origin,payload:{nonce,data}},backend)
  expect(dep.ok).toBe(true)
  const depDup=await depositRelayCallback({requestId,origin,payload:{nonce,data}},backend)
  expect(depDup).toMatchObject({ok:false,status:409})

  // Wrong claimToken rejected 403
  const badClaim=await claimRelayCallback({requestId,claimToken:bs58.encode(nacl.randomBytes(32)),origin},backend)
  expect(badClaim).toMatchObject({ok:false,status:403})

  // Valid claim returns payload once, then atomic GETDEL rejects replay with 404
  const claimed=await claimRelayCallback({requestId,claimToken,origin},backend)
  expect(claimed).toMatchObject({ok:true,status:'ready',kind:'connect',wallet:'Phantom'})
  const replayed=await claimRelayCallback({requestId,claimToken,origin},backend)
  expect(replayed).toMatchObject({ok:false,status:404})

  // Rate limit triggers after threshold
  const ip='test-ip-'+Date.now()
  expect(checkRelayRateLimit(ip,2,60_000)).toBe(true)
  expect(checkRelayRateLimit(ip,2,60_000)).toBe(true)
  expect(checkRelayRateLimit(ip,2,60_000)).toBe(false)
})

it('completes two-browser encrypted connect, relayed v0 partial signing, and abandoned cancellation retry',async()=>{
  const backend=createMemoryRelayBackend()
  const fetcher=createRelayFetcher(backend,'https://fixture.example')
  const safariStorage=memoryStorage()
  vi.stubGlobal('localStorage',safariStorage)
  vi.stubGlobal('location',new URL('https://fixture.example/#activity'))

  // 1. Browser A (Safari) initiates Phantom connect and registers relay
  const ownerKp=Keypair.generate()
  const walletBox=nacl.box.keyPair()
  const {url,relayed,state}=await prepareConnectRedirect('Phantom',fetcher)
  expect(relayed).toBe(true)
  const connectReq=new URL(url)
  const dappPub=bs58.decode(connectReq.searchParams.get('dapp_encryption_public_key')!)

  // 2. Browser B (default browser) deposits still-encrypted Phantom response
  const cNonce=nacl.randomBytes(24)
  const cData=nacl.box(
    new TextEncoder().encode(JSON.stringify({public_key:ownerKp.publicKey.toBase58(),session:'relay-sess'})),
    cNonce,
    dappPub,
    walletBox.secretKey
  )
  const dep=await depositRelayCallback({
    requestId:state,
    origin:'https://fixture.example',
    payload:{
      walletEncryptionPublicKey:bs58.encode(walletBox.publicKey),
      nonce:bs58.encode(cNonce),
      data:bs58.encode(cData),
    },
  },backend)
  expect(dep.ok).toBe(true)

  // 3. Browser A claims and decrypts locally with its private dappSecretKey
  const claimed=await claimRelayedConnect(fetcher)
  expect(claimed.status).toBe('connected')
  const session=loadMobileSession()!
  expect(session.address).toBe(ownerKp.publicKey.toBase58())

  // 4. Browser A initiates partially-signed v0 tx; wallet cancels -> receipt becomes 'abandoned', allowing retry!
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
  const jupSig=ed25519Sign(jupiterKp,msg.serialize())
  tx.signatures[1]=jupSig
  const approval:ClientApproval={
    leg:'leg-1',
    owner:ownerKp.publicKey.toBase58(),
    market:'POLY-RELAY',
    order:'order-relay',
    wire:encodeWireBase64(tx.serialize()),
    validUntil:Date.now()+60_000,
    submission:'venue',
    messageId:createHash('sha256').update(msg.serialize()).digest('hex'),
    review:'rev-token',
  }
  const store=recoveryStore(safariStorage)
  const submitted:Uint8Array[]=[]
  const ports={
    authorized:async()=>true,
    persist:store.persist,
    submit:vi.fn(async(_:unknown,wire:Uint8Array)=>{
      submitted.push(wire)
      return VersionedTransaction.deserialize(wire).signatures[0]
    }),
  }

  const firstSign=await initiateCrossAppSigning(session,approval,ports,fetcher)
  expect(firstSign.relayed).toBe(true)
  // Browser B deposits cancellation
  await depositRelayCallback({requestId:firstSign.state,origin:'https://fixture.example',payload:{errorCode:'4001'}},backend)
  const cancelRes=await finalizeRelayedCrossAppSigning(session,()=>ports,fetcher)
  expect(cancelRes).toEqual({status:'cancelled'})
  expect(store.list(session.address)[0].state).toBe('abandoned')
  expect(ports.submit).not.toHaveBeenCalled()

  // 5. Retry succeeds cleanly because prior intent was 'abandoned', preserving Jupiter's pre-signature!
  const secondSign=await initiateCrossAppSigning(session,approval,ports,fetcher)
  const signedTx=VersionedTransaction.deserialize(tx.serialize())
  signedTx.signatures[0]=ed25519Sign(ownerKp,msg.serialize())
  const sNonce=nacl.randomBytes(24)
  const sData=nacl.box(
    new TextEncoder().encode(JSON.stringify({transaction:bs58.encode(signedTx.serialize())})),
    sNonce,
    dappPub,
    walletBox.secretKey
  )
  await depositRelayCallback({
    requestId:secondSign.state,
    origin:'https://fixture.example',
    payload:{nonce:bs58.encode(sNonce),data:bs58.encode(sData)},
  },backend)
  const done=await finalizeRelayedCrossAppSigning(session,()=>ports,fetcher)
  expect(done.status).toBe('submitted')
  expect(store.list(session.address)[0].state).toBe('submitted')
  expect(VersionedTransaction.deserialize(submitted[0]).signatures[1]).toEqual(jupSig)
})
