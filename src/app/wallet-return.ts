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

interface PendingConnect {
  name:WalletName
  state:string
  publicKey:string
  secret:string
  until:number
  hash:string
  origin:string
}

interface PendingSign {
  name:WalletName
  owner:string
  state:string
  until:number
  hash:string
  origin:string
  approval:ClientApproval
}

function isWalletName(value:unknown):value is WalletName{
  return value==='Phantom'||value==='Solflare'
}

function decodeBase58(value:string|null):Uint8Array{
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

export function hasPendingConnect():boolean{
  try{
    const raw=localStorage.getItem(pendingConnectKey)
    if(!raw)return false
    const parsed=JSON.parse(raw) as Partial<PendingConnect>
    return typeof parsed.until==='number'&&Date.now()<=parsed.until
  }catch{return false}
}

export function hasPendingSign():boolean{
  try{
    const raw=localStorage.getItem(pendingSignKey)
    if(!raw)return false
    const parsed=JSON.parse(raw) as Partial<PendingSign>
    return typeof parsed.until==='number'&&Date.now()<=parsed.until
  }catch{return false}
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

export function connectUrl(name:WalletName){
  const pair=nacl.box.keyPair()
  const state=bs58.encode(nacl.randomBytes(24))
  const redirect=new URL(location.pathname,location.origin)
  redirect.searchParams.set('wallet_return',state)
  const pending:PendingConnect={
    name,
    state,
    publicKey:bs58.encode(pair.publicKey),
    secret:bs58.encode(pair.secretKey),
    until:Date.now()+PENDING_TTL_MS,
    hash:location.hash,
    origin:location.origin,
  }
  localStorage.setItem(pendingConnectKey,JSON.stringify(pending))
  const url=new URL(name==='Phantom'?'https://phantom.com/ul/v1/connect':'https://solflare.com/ul/v1/connect')
  url.search=new URLSearchParams({
    app_url:location.origin,
    redirect_link:redirect.href,
    cluster:'mainnet-beta',
    dapp_encryption_public_key:pending.publicKey,
  }).toString()
  return url.href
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
  if(url.searchParams.has('errorCode')){
    throw new WalletReturnError('cancelled','Wallet connection cancelled or declined.')
  }
  const walletPubKeyParam=url.searchParams.get(pending.name.toLowerCase()+'_encryption_public_key')
  const walletPubKeyBytes=decodeBase58(walletPubKeyParam)
  const nonceBytes=decodeBase58(url.searchParams.get('nonce'))
  const dataBytes=decodeBase58(url.searchParams.get('data'))
  const secretBytes=decodeBase58(pending.secret??null)
  if(walletPubKeyBytes.length!==32||nonceBytes.length!==24||secretBytes.length!==32){
    throw new WalletReturnError('invalid_response','Could not verify the wallet response.')
  }
  const payload=nacl.box.open(dataBytes,nonceBytes,walletPubKeyBytes,secretBytes)
  if(!payload)throw new WalletReturnError('invalid_response','Could not verify the wallet response.')
  const data=JSON.parse(new TextDecoder().decode(payload)) as {session?:unknown;public_key?:unknown}
  if(typeof data.session!=='string'||!data.session||!is32ByteKey(data.public_key)){
    throw new WalletReturnError('invalid_response','Wallet returned an invalid account.')
  }
  // Clear any prior pending sign request when a new connection or account switch completes.
  cancelSignReturn()
  const now=Date.now()
  const mobileSession:MobileSession={
    name:pending.name,
    address:data.public_key,
    session:data.session,
    walletPublicKey:walletPubKeyParam!,
    dappPublicKey:pending.publicKey!,
    dappSecretKey:pending.secret!,
    origin:location.origin,
    createdAt:now,
    expiresAt:now+SESSION_TTL_MS,
  }
  saveMobileSession(mobileSession)
  return mobileSession
}

export function signTransactionUrl(session:MobileSession,approval:ClientApproval,wire:Uint8Array){
  if(session.origin!==location.origin)throw new WalletReturnError('invalid_response','Wallet session origin mismatch.')
  if(Date.now()>=session.expiresAt)throw new WalletReturnError('expired','Mobile wallet session expired. Reconnect your wallet.')
  if(session.address!==approval.owner)throw new WalletReturnError('account_mismatch','Connected wallet does not match the approved transaction owner.')
  if(Date.now()>=approval.validUntil)throw new WalletReturnError('expired','Execution unavailable or expired')
  const state=bs58.encode(nacl.randomBytes(24))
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
  const redirect=new URL(location.pathname,location.origin)
  redirect.searchParams.set('wallet_sign',state)
  const pending:PendingSign={
    name:session.name,
    owner:approval.owner,
    state,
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
  return {url:url.href,state}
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
  if(url.searchParams.has('errorCode')){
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
  const nonceBytes=decodeBase58(url.searchParams.get('nonce'))
  const dataBytes=decodeBase58(url.searchParams.get('data'))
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
  const signedWire=decodeBase58(data.transaction)
  return {approval:pending.approval,signedWire}
}
