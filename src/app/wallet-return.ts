import nacl from 'tweetnacl'
import bs58 from 'bs58'
import type {WalletName} from './wallet-link'
import type {ClientApproval} from '../product/signing'

const pendingConnectKey='eventshield:wallet-return:v1'
const pendingSignKey='eventshield:wallet-sign:v1'
const mobileSessionKey='eventshield:mobile-session:v1'
const consumedStatesKey='eventshield:wallet-consumed:v1'

const PENDING_TTL_MS=120_000
const SESSION_TTL_MS=30*60_000
const MAX_CONSUMED_STATES=16

export type WalletReturnErrorCode =
  | 'cross_browser_context'
  | 'expired'
  | 'replayed'
  | 'cancelled'
  | 'account_mismatch'
  | 'invalid_response'

export class WalletReturnError extends Error {
  readonly code:WalletReturnErrorCode
  constructor(code:WalletReturnErrorCode,message:string){
    super(message)
    this.name='WalletReturnError'
    this.code=code
  }
}

export interface MobileSession {
  name:WalletName
  address:string
  session:string
  walletPublicKey:string
  dappPublicKey:string
  dappSecretKey:string
  origin:string
  createdAt:number
  expiresAt:number
}

export interface PendingConnect {
  name:WalletName
  state:string
  claimToken:string
  relayed:boolean
  publicKey:string
  secret:string
  until:number
  hash:string
  origin:string
}

export interface PendingSign {
  name:WalletName
  owner:string
  state:string
  claimToken:string
  relayed:boolean
  until:number
  hash:string
  origin:string
  approval:ClientApproval
}

export interface EncryptedCallbackParams {
  walletEncryptionPublicKey?:string
  nonce?:string
  data?:string
  errorCode?:string
  errorMessage?:string
}

export interface PreparedMobileConnect {
  name:WalletName
  url:string
  pending:PendingConnect
  registered:boolean
}

function isWalletName(value:unknown):value is WalletName{
  return value==='Phantom'||value==='Solflare'
}

function decodeBase58(value:string|null|undefined):Uint8Array{
  if(!value)throw new WalletReturnError('invalid_response','Missing wallet callback parameter.')
  try{return bs58.decode(value)}catch{throw new WalletReturnError('invalid_response','Could not verify the wallet response.')}
}

function is32ByteKey(value:unknown):value is string{
  if(typeof value!=='string'||!value)return false
  try{return bs58.decode(value).length===32}catch{return false}
}

function readConsumedStates():string[]{
  try{
    const parsed=JSON.parse(localStorage.getItem(consumedStatesKey)??'[]')
    return Array.isArray(parsed)?parsed.filter((v):v is string=>typeof v==='string'):[]
  }catch{return []}
}

function markStateConsumed(state:string){
  try{
    const next=[...readConsumedStates().filter(s=>s!==state),state].slice(-MAX_CONSUMED_STATES)
    localStorage.setItem(consumedStatesKey,JSON.stringify(next))
  }catch{}
}

function wasStateConsumed(state:string):boolean{
  return readConsumedStates().includes(state)
}

async function sha256HexBrowser(value:string):Promise<string>{
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
}

export function getPendingConnect():PendingConnect|null{
  try{
    const raw=localStorage.getItem(pendingConnectKey)
    if(!raw)return null
    const parsed=JSON.parse(raw) as Partial<PendingConnect>
    if(typeof parsed.until!=='number'||Date.now()>parsed.until){
      localStorage.removeItem(pendingConnectKey)
      return null
    }
    return parsed as PendingConnect
  }catch{return null}
}

export function getPendingSign():PendingSign|null{
  try{
    const raw=localStorage.getItem(pendingSignKey)
    if(!raw)return null
    const parsed=JSON.parse(raw) as Partial<PendingSign>
    if(typeof parsed.until!=='number'||Date.now()>parsed.until||!parsed.approval||Date.now()>=parsed.approval.validUntil){
      localStorage.removeItem(pendingSignKey)
      return null
    }
    return parsed as PendingSign
  }catch{return null}
}

export function hasPendingConnect():boolean{
  return getPendingConnect()!==null
}

export function hasPendingSign():boolean{
  return getPendingSign()!==null
}

export function cancelReturn(){
  localStorage.removeItem(pendingConnectKey)
}

export function cancelSignReturn(){
  localStorage.removeItem(pendingSignKey)
}

export function clearMobileSession(){
  localStorage.removeItem(mobileSessionKey)
  localStorage.removeItem(pendingConnectKey)
  localStorage.removeItem(pendingSignKey)
}

export function loadMobileSession():MobileSession|null{
  try{
    const raw=localStorage.getItem(mobileSessionKey)
    if(!raw)return null
    const parsed=JSON.parse(raw) as Partial<MobileSession>
    if(
      !isWalletName(parsed.name)||
      !is32ByteKey(parsed.address)||
      typeof parsed.session!=='string'||!parsed.session||
      !is32ByteKey(parsed.walletPublicKey)||
      !is32ByteKey(parsed.dappPublicKey)||
      !is32ByteKey(parsed.dappSecretKey)||
      parsed.origin!==location.origin||
      typeof parsed.expiresAt!=='number'||Date.now()>=parsed.expiresAt
    ){
      localStorage.removeItem(mobileSessionKey)
      return null
    }
    return parsed as MobileSession
  }catch{
    localStorage.removeItem(mobileSessionKey)
    return null
  }
}

export function saveMobileSession(session:MobileSession){
  localStorage.setItem(mobileSessionKey,JSON.stringify(session))
}

function createConnectArtifacts(name:WalletName,redirectPath:string,relayed:boolean){
  const pair=nacl.box.keyPair()
  const state=bs58.encode(nacl.randomBytes(32))
  const claimToken=bs58.encode(nacl.randomBytes(32))
  const redirect=new URL(redirectPath,location.origin)
  redirect.searchParams.set('wallet_return',state)
  if(redirectPath==='/wallet-callback'){
    redirect.searchParams.set('wallet',name)
  }
  const pending:PendingConnect={
    name,
    state,
    claimToken,
    relayed,
    publicKey:bs58.encode(pair.publicKey),
    secret:bs58.encode(pair.secretKey),
    until:Date.now()+PENDING_TTL_MS,
    hash:location.hash,
    origin:location.origin,
  }
  const url=new URL(name==='Phantom'?'https://phantom.com/ul/v1/connect':'https://solflare.com/ul/v1/connect')
  url.search=new URLSearchParams({
    app_url:location.origin,
    redirect_link:redirect.href,
    cluster:'mainnet-beta',
    dapp_encryption_public_key:pending.publicKey,
  }).toString()
  return {url:url.href,pending}
}

function buildConnectRequest(name:WalletName,redirectPath:string,relayed:boolean){
  const artifacts=createConnectArtifacts(name,redirectPath,relayed)
  localStorage.setItem(pendingConnectKey,JSON.stringify(artifacts.pending))
  return artifacts
}

export function createPreparedConnect(name:WalletName):PreparedMobileConnect{
  const {url,pending}=createConnectArtifacts(name,'/wallet-callback',false)
  return {name,url,pending,registered:false}
}

export async function registerPreparedConnect(
  prepared:PreparedMobileConnect,
  fetcher:typeof fetch=fetch
):Promise<PreparedMobileConnect>{
  try{
    const claimHash=await sha256HexBrowser(prepared.pending.claimToken)
    const res=await fetcher('/api/wallet-relay',{
      method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({
        action:'register',
        requestId:prepared.pending.state,
        claimHash,
        kind:'connect',
        wallet:prepared.name,
      }),
      cache:'no-store',
    })
    if(res.ok){
      const updated:PreparedMobileConnect={
        ...prepared,
        registered:true,
        pending:{...prepared.pending,relayed:true},
      }
      // If user already tapped before registration resolved, upgrade stored pending entry to relayed=true
      const stored=getPendingConnect()
      if(stored&&stored.state===prepared.pending.state){
        localStorage.setItem(pendingConnectKey,JSON.stringify(updated.pending))
      }
      return updated
    }
  }catch{
    // Relay unavailable; same-browser callback on /wallet-callback still works.
  }
  return prepared
}

export function commitPreparedConnect(prepared:PreparedMobileConnect):PendingConnect{
  const pending:PendingConnect={
    ...prepared.pending,
    until:Date.now()+PENDING_TTL_MS,
    hash:location.hash,
  }
  localStorage.setItem(pendingConnectKey,JSON.stringify(pending))
  if(!prepared.registered){
    // Non-blocking fallback registration if user tapped before modal pre-registration finished
    void sha256HexBrowser(pending.claimToken).then(claimHash=>
      fetch('/api/wallet-relay',{
        method:'POST',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({
          action:'register',
          requestId:pending.state,
          claimHash,
          kind:'connect',
          wallet:prepared.name,
        }),
        cache:'no-store',
        keepalive:true,
      }).then(res=>{
        if(res.ok){
          const current=getPendingConnect()
          if(current&&current.state===pending.state){
            localStorage.setItem(pendingConnectKey,JSON.stringify({...current,relayed:true}))
          }
        }
      })
    ).catch(()=>{})
  }
  return pending
}

export function connectUrl(name:WalletName){
  return buildConnectRequest(name,location.pathname,false).url
}

export async function prepareConnectRedirect(
  name:WalletName,
  fetcher:typeof fetch=fetch
):Promise<{url:string;relayed:boolean;state:string}>{
  const {url,pending}=buildConnectRequest(name,'/wallet-callback',false)
  let relayed=false
  try{
    const claimHash=await sha256HexBrowser(pending.claimToken)
    const res=await fetcher('/api/wallet-relay',{
      method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({action:'register',requestId:pending.state,claimHash,kind:'connect',wallet:name}),
      cache:'no-store',
    })
    if(res.ok){
      relayed=true
      localStorage.setItem(pendingConnectKey,JSON.stringify({...pending,relayed:true}))
    }
  }catch{
    // Relay unavailable; same-browser callback on /wallet-callback still works.
  }
  return {url,relayed,state:pending.state}
}

export function completeConnectFromParams(pending:PendingConnect,params:EncryptedCallbackParams):MobileSession{
  if(params.errorCode){
    throw new WalletReturnError('cancelled','Wallet connection cancelled or declined.')
  }
  const walletPubKeyBytes=decodeBase58(params.walletEncryptionPublicKey)
  const nonceBytes=decodeBase58(params.nonce)
  const dataBytes=decodeBase58(params.data)
  const secretBytes=decodeBase58(pending.secret)
  if(walletPubKeyBytes.length!==32||nonceBytes.length!==24||secretBytes.length!==32){
    throw new WalletReturnError('invalid_response','Could not verify the wallet response.')
  }
  const payload=nacl.box.open(dataBytes,nonceBytes,walletPubKeyBytes,secretBytes)
  if(!payload)throw new WalletReturnError('invalid_response','Could not verify the wallet response.')
  const data=JSON.parse(new TextDecoder().decode(payload)) as {session?:unknown;public_key?:unknown}
  if(typeof data.session!=='string'||!data.session||!is32ByteKey(data.public_key)){
    throw new WalletReturnError('invalid_response','Wallet returned an invalid account.')
  }
  cancelSignReturn()
  const now=Date.now()
  const mobileSession:MobileSession={
    name:pending.name,
    address:data.public_key,
    session:data.session,
    walletPublicKey:params.walletEncryptionPublicKey!,
    dappPublicKey:pending.publicKey,
    dappSecretKey:pending.secret,
    origin:location.origin,
    createdAt:now,
    expiresAt:now+SESSION_TTL_MS,
  }
  saveMobileSession(mobileSession)
  return mobileSession
}

export function consumeReturn():MobileSession|null{
  const url=new URL(location.href)
  const state=url.searchParams.get('wallet_return')
  if(!state){
    try{
      const previous=localStorage.getItem(pendingConnectKey)
      if(previous&&JSON.parse(previous).until<=Date.now())cancelReturn()
    }catch{cancelReturn()}
    return null
  }
  history.replaceState(null,'',url.pathname)
  if(wasStateConsumed(state)){
    throw new WalletReturnError('replayed','This wallet connection callback was already used or expired. Tap Connect Wallet to start again.')
  }
  const raw=localStorage.getItem(pendingConnectKey)
  if(!raw){
    if(url.searchParams.has('errorCode')){
      throw new WalletReturnError('cancelled','Wallet connection cancelled or declined.')
    }
    throw new WalletReturnError(
      'cross_browser_context',
      'Wallet returned in this browser, but the connection started in another browser (iOS opens HTTPS callbacks in your default browser). Tap Connect Wallet here, or open EventShield inside Phantom or Solflare.'
    )
  }
  cancelReturn()
  const pending=JSON.parse(raw) as Partial<PendingConnect>
  if(!isWalletName(pending.name)||pending.origin!==location.origin||typeof pending.until!=='number'||Date.now()>pending.until){
    throw new WalletReturnError('expired','This wallet connection request expired. Connect again in this browser.')
  }
  if(pending.state!==state){
    throw new WalletReturnError('replayed','This wallet connection callback did not match the active request or expired.')
  }
  markStateConsumed(state)
  if(typeof pending.hash==='string'&&/^#[a-z]+$/.test(pending.hash)){
    history.replaceState(null,'',url.pathname+pending.hash)
  }
  return completeConnectFromParams(pending as PendingConnect,{
    walletEncryptionPublicKey:url.searchParams.get(pending.name.toLowerCase()+'_encryption_public_key')??undefined,
    nonce:url.searchParams.get('nonce')??undefined,
    data:url.searchParams.get('data')??undefined,
    errorCode:url.searchParams.get('errorCode')??undefined,
    errorMessage:url.searchParams.get('errorMessage')??undefined,
  })
}

export async function claimRelayedConnect(
  fetcher:typeof fetch=fetch
):Promise<{status:'none'|'pending'}|{status:'connected';session:MobileSession}>{
  const pending=getPendingConnect()
  if(!pending||!pending.relayed)return {status:'none'}
  const res=await fetcher('/api/wallet-relay',{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({action:'claim',requestId:pending.state,claimToken:pending.claimToken}),
    cache:'no-store',
  })
  if(res.status===202)return {status:'pending'}
  if(!res.ok){
    if(res.status===404||res.status===410){
      cancelReturn()
      throw new WalletReturnError('expired','Wallet connection request expired or was already consumed.')
    }
    return {status:'pending'}
  }
  const body=await res.json() as {status:string;callback?:EncryptedCallbackParams}
  if(body.status!=='ready'||!body.callback)return {status:'pending'}
  cancelReturn()
  markStateConsumed(pending.state)
  const session=completeConnectFromParams(pending,body.callback)
  return {status:'connected',session}
}

function buildSignRequest(session:MobileSession,approval:ClientApproval,wire:Uint8Array,redirectPath:string,relayed:boolean){
  if(session.origin!==location.origin)throw new WalletReturnError('invalid_response','Wallet session origin mismatch.')
  if(Date.now()>=session.expiresAt)throw new WalletReturnError('expired','Mobile wallet session expired. Reconnect your wallet.')
  if(session.address!==approval.owner)throw new WalletReturnError('account_mismatch','Connected wallet does not match the approved transaction owner.')
  if(Date.now()>=approval.validUntil)throw new WalletReturnError('expired','Execution unavailable or expired')
  const state=bs58.encode(nacl.randomBytes(32))
  const claimToken=bs58.encode(nacl.randomBytes(32))
  const nonce=nacl.randomBytes(24)
  const payloadBytes=new TextEncoder().encode(JSON.stringify({
    transaction:bs58.encode(wire),
    session:session.session,
  }))
  const encrypted=nacl.box(
    payloadBytes,
    nonce,
    bs58.decode(session.walletPublicKey),
    bs58.decode(session.dappSecretKey)
  )
  const redirect=new URL(redirectPath,location.origin)
  redirect.searchParams.set('wallet_sign',state)
  if(redirectPath==='/wallet-callback'){
    redirect.searchParams.set('wallet',session.name)
  }
  const pending:PendingSign={
    name:session.name,
    owner:approval.owner,
    state,
    claimToken,
    relayed,
    until:Math.min(Date.now()+PENDING_TTL_MS,approval.validUntil),
    hash:location.hash,
    origin:location.origin,
    approval,
  }
  localStorage.setItem(pendingSignKey,JSON.stringify(pending))
  const url=new URL(session.name==='Phantom'?'https://phantom.com/ul/v1/signTransaction':'https://solflare.com/ul/v1/signTransaction')
  url.search=new URLSearchParams({
    dapp_encryption_public_key:session.dappPublicKey,
    nonce:bs58.encode(nonce),
    redirect_link:redirect.href,
    payload:bs58.encode(encrypted),
  }).toString()
  return {url:url.href,state,pending}
}

export function signTransactionUrl(session:MobileSession,approval:ClientApproval,wire:Uint8Array){
  const {url,state}=buildSignRequest(session,approval,wire,location.pathname,false)
  return {url,state}
}

export async function prepareSignRedirect(
  session:MobileSession,
  approval:ClientApproval,
  wire:Uint8Array,
  fetcher:typeof fetch=fetch
):Promise<{url:string;state:string;relayed:boolean}>{
  const {url,state,pending}=buildSignRequest(session,approval,wire,'/wallet-callback',false)
  let relayed=false
  try{
    const claimHash=await sha256HexBrowser(pending.claimToken)
    const res=await fetcher('/api/wallet-relay',{
      method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({action:'register',requestId:pending.state,claimHash,kind:'sign',wallet:session.name}),
      cache:'no-store',
    })
    if(res.ok){
      relayed=true
      localStorage.setItem(pendingSignKey,JSON.stringify({...pending,relayed:true}))
    }
  }catch{
    // Relay unavailable; same-browser callback still works.
  }
  return {url,state,relayed}
}

export function completeSignFromParams(
  pending:PendingSign,
  activeSession:MobileSession|null,
  params:EncryptedCallbackParams
):{approval:ClientApproval;signedWire:Uint8Array}{
  if(params.errorCode){
    throw new WalletReturnError('cancelled','Transaction signing cancelled or rejected in wallet.')
  }
  if(
    !activeSession||
    activeSession.origin!==location.origin||
    Date.now()>=activeSession.expiresAt||
    activeSession.name!==pending.name||
    activeSession.address!==pending.owner
  ){
    throw new WalletReturnError('account_mismatch','Wallet account changed or session expired. Signing response rejected.')
  }
  const nonceBytes=decodeBase58(params.nonce)
  const dataBytes=decodeBase58(params.data)
  if(nonceBytes.length!==24){
    throw new WalletReturnError('invalid_response','Could not verify the signed transaction response.')
  }
  const payload=nacl.box.open(
    dataBytes,
    nonceBytes,
    bs58.decode(activeSession.walletPublicKey),
    bs58.decode(activeSession.dappSecretKey)
  )
  if(!payload)throw new WalletReturnError('invalid_response','Could not verify the signed transaction response.')
  const data=JSON.parse(new TextDecoder().decode(payload)) as {transaction?:unknown}
  if(typeof data.transaction!=='string'||!data.transaction){
    throw new WalletReturnError('invalid_response','Wallet did not return a signed transaction.')
  }
  return {approval:pending.approval,signedWire:decodeBase58(data.transaction)}
}

export function consumeSignReturn(activeSession:MobileSession|null):{approval:ClientApproval;signedWire:Uint8Array}|null{
  const url=new URL(location.href)
  const state=url.searchParams.get('wallet_sign')
  if(!state){
    try{
      const previous=localStorage.getItem(pendingSignKey)
      if(previous&&JSON.parse(previous).until<=Date.now())cancelSignReturn()
    }catch{cancelSignReturn()}
    return null
  }
  history.replaceState(null,'',url.pathname)
  if(wasStateConsumed(state)){
    throw new WalletReturnError('replayed','Signing request already processed, replayed, or expired.')
  }
  const raw=localStorage.getItem(pendingSignKey)
  if(!raw){
    if(url.searchParams.has('errorCode')){
      throw new WalletReturnError('cancelled','Transaction signing cancelled or rejected in wallet.')
    }
    throw new WalletReturnError(
      'cross_browser_context',
      'Signed transaction returned in a different browser than the one that started signing. No transaction was submitted. Return to your original browser or open EventShield inside Phantom or Solflare to check Activity before retrying.'
    )
  }
  cancelSignReturn()
  const pending=JSON.parse(raw) as Partial<PendingSign>
  if(
    !isWalletName(pending.name)||
    pending.origin!==location.origin||
    typeof pending.until!=='number'||
    Date.now()>pending.until||
    !pending.approval||
    Date.now()>=pending.approval.validUntil
  ){
    throw new WalletReturnError('expired','Signing request expired. Re-inspect the transaction to try again.')
  }
  if(pending.state!==state){
    throw new WalletReturnError('replayed','Signing callback did not match the active request or was replayed.')
  }
  markStateConsumed(state)
  if(typeof pending.hash==='string'&&/^#[a-z]+$/.test(pending.hash)){
    history.replaceState(null,'',url.pathname+pending.hash)
  }
  return completeSignFromParams(pending as PendingSign,activeSession,{
    nonce:url.searchParams.get('nonce')??undefined,
    data:url.searchParams.get('data')??undefined,
    errorCode:url.searchParams.get('errorCode')??undefined,
    errorMessage:url.searchParams.get('errorMessage')??undefined,
  })
}

export async function claimRelayedSign(
  activeSession:MobileSession|null,
  fetcher:typeof fetch=fetch
):Promise<
  | {status:'none'|'pending'}
  | {status:'ready';approval:ClientApproval;signedWire:Uint8Array}
  | {status:'cancelled';approval:ClientApproval}
>{
  const pending=getPendingSign()
  if(!pending||!pending.relayed)return {status:'none'}
  const res=await fetcher('/api/wallet-relay',{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({action:'claim',requestId:pending.state,claimToken:pending.claimToken}),
    cache:'no-store',
  })
  if(res.status===202)return {status:'pending'}
  if(!res.ok){
    if(res.status===404||res.status===410){
      cancelSignReturn()
      throw new WalletReturnError('expired','Signing request expired or was already consumed.')
    }
    return {status:'pending'}
  }
  const body=await res.json() as {status:string;callback?:EncryptedCallbackParams}
  if(body.status!=='ready'||!body.callback)return {status:'pending'}
  cancelSignReturn()
  markStateConsumed(pending.state)
  if(body.callback.errorCode){
    return {status:'cancelled',approval:pending.approval}
  }
  const completed=completeSignFromParams(pending,activeSession,body.callback)
  return {status:'ready',...completed}
}
