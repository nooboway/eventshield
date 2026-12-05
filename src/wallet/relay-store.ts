import {createHash,timingSafeEqual} from 'node:crypto'

export type RelayKind = 'connect' | 'sign'
export type RelayWallet = 'Phantom' | 'Solflare'

export interface EncryptedCallbackPayload {
  walletEncryptionPublicKey?:string
  nonce?:string
  data?:string
  errorCode?:string
  errorMessage?:string
  receivedAt:number
}

export interface RelayRecord {
  kind:RelayKind
  wallet:RelayWallet
  origin:string
  claimHash:string
  createdAt:number
  expiresAt:number
  callback?:EncryptedCallbackPayload
}

export interface RelayBackend {
  setIfAbsent(key:string,value:string,ttlSeconds:number):Promise<boolean>
  get(key:string):Promise<string|null>
  set(key:string,value:string,ttlSeconds:number):Promise<void>
  getDel(key:string):Promise<string|null>
}

export const RELAY_TTL_SECONDS=120
const KEY_PREFIX='es:wcb:v1:'
const REQUEST_ID_RE=/^[A-Za-z0-9_-]{32,64}$/
const SHA256_HEX_RE=/^[0-9a-f]{64}$/
const BASE58_RE=/^[1-9A-HJ-NP-Za-km-z]+$/

export function sha256Hex(value:string):string{
  return createHash('sha256').update(value).digest('hex')
}

function safeHexEqual(a:string,b:string):boolean{
  if(a.length!==b.length||a.length!==64)return false
  return timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'))
}

function upstashConfig(){
  const url=(process.env.UPSTASH_REDIS_REST_URL??process.env.KV_REST_API_URL??'').trim().replace(/\/+$/,'')
  const token=(process.env.UPSTASH_REDIS_REST_TOKEN??process.env.KV_REST_API_TOKEN??'').trim()
  return url&&token?{url,token}:null
}

export function isRelayConfigured():boolean{
  if(upstashConfig())return true
  // Allow in-memory TTL relay only outside Vercel/production (local dev & automated tests)
  return !process.env.VERCEL
}

function createUpstashBackend(url:string,token:string):RelayBackend{
  async function cmd<T>(args:unknown[]):Promise<T>{
    const res=await fetch(url,{
      method:'POST',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify(args),
      cache:'no-store',
      signal:AbortSignal.timeout(8000),
    })
    if(!res.ok)throw Error('Relay storage unavailable')
    const body=await res.json() as {result?:T;error?:string}
    if(body.error)throw Error('Relay storage error')
    return body.result as T
  }
  return {
    async setIfAbsent(key,value,ttlSeconds){
      const result=await cmd<string|null>(['SET',key,value,'EX',ttlSeconds,'NX'])
      return result==='OK'
    },
    async get(key){
      return (await cmd<string|null>(['GET',key]))??null
    },
    async set(key,value,ttlSeconds){
      await cmd<string>(['SET',key,value,'EX',Math.max(1,ttlSeconds)])
    },
    async getDel(key){
      return (await cmd<string|null>(['GETDEL',key]))??null
    },
  }
}

export function createMemoryRelayBackend():RelayBackend{
  const entries=new Map<string,{value:string;expiresAt:number}>()
  const prune=()=>{
    const now=Date.now()
    for(const [k,v] of entries)if(v.expiresAt<=now)entries.delete(k)
  }
  return {
    async setIfAbsent(key,value,ttlSeconds){
      prune()
      if(entries.has(key))return false
      entries.set(key,{value,expiresAt:Date.now()+ttlSeconds*1000})
      return true
    },
    async get(key){
      prune()
      return entries.get(key)?.value??null
    },
    async set(key,value,ttlSeconds){
      prune()
      entries.set(key,{value,expiresAt:Date.now()+Math.max(1,ttlSeconds)*1000})
    },
    async getDel(key){
      prune()
      const hit=entries.get(key)
      entries.delete(key)
      return hit?.value??null
    },
  }
}

const defaultMemoryBackend=createMemoryRelayBackend()

function resolveBackend(override?:RelayBackend):RelayBackend|null{
  if(override)return override
  const cfg=upstashConfig()
  if(cfg)return createUpstashBackend(cfg.url,cfg.token)
  if(!process.env.VERCEL)return defaultMemoryBackend
  return null
}

// Per-IP sliding-window rate limiter (30 requests / 60s)
const rateBuckets=new Map<string,number[]>()
export function checkRelayRateLimit(ip:string,limit=30,windowMs=60_000):boolean{
  const now=Date.now()
  const cutoff=now-windowMs
  const existing=(rateBuckets.get(ip)??[]).filter(t=>t>cutoff)
  if(existing.length>=limit){
    rateBuckets.set(ip,existing)
    return false
  }
  existing.push(now)
  rateBuckets.set(ip,existing)
  if(rateBuckets.size>2000){
    for(const [k,v] of rateBuckets)if(!v.some(t=>t>cutoff))rateBuckets.delete(k)
  }
  return true
}

export function validateRequestId(id:unknown):id is string{
  return typeof id==='string'&&REQUEST_ID_RE.test(id)
}

export function validateCallbackInput(input:Record<string,unknown>):EncryptedCallbackPayload|null{
  const errorCode=typeof input.errorCode==='string'&&input.errorCode.length<=64?input.errorCode:undefined
  const errorMessage=typeof input.errorMessage==='string'&&input.errorMessage.length<=256?input.errorMessage:undefined
  if(errorCode){
    return {errorCode,errorMessage,receivedAt:Date.now()}
  }
  const nonce=typeof input.nonce==='string'&&input.nonce.length>=20&&input.nonce.length<=64&&BASE58_RE.test(input.nonce)?input.nonce:undefined
  const data=typeof input.data==='string'&&input.data.length>=16&&input.data.length<=8192&&BASE58_RE.test(input.data)?input.data:undefined
  const walletEncryptionPublicKey=
    typeof input.walletEncryptionPublicKey==='string'&&
    input.walletEncryptionPublicKey.length>=32&&
    input.walletEncryptionPublicKey.length<=64&&
    BASE58_RE.test(input.walletEncryptionPublicKey)
      ?input.walletEncryptionPublicKey
      :undefined
  if(!nonce||!data)return null
  return {walletEncryptionPublicKey,nonce,data,receivedAt:Date.now()}
}

export async function registerRelayRequest(
  params:{requestId:unknown;claimHash:unknown;kind:unknown;wallet:unknown;origin:string},
  backendOverride?:RelayBackend
):Promise<{ok:true;expiresAt:number}|{ok:false;status:number;error:string}>{
  const backend=resolveBackend(backendOverride)
  if(!backend)return {ok:false,status:503,error:'Cross-browser relay not configured'}
  if(!validateRequestId(params.requestId))return {ok:false,status:400,error:'Invalid request identifier'}
  if(typeof params.claimHash!=='string'||!SHA256_HEX_RE.test(params.claimHash))return {ok:false,status:400,error:'Invalid session binding'}
  if(params.kind!=='connect'&&params.kind!=='sign')return {ok:false,status:400,error:'Invalid request kind'}
  if(params.wallet!=='Phantom'&&params.wallet!=='Solflare')return {ok:false,status:400,error:'Unsupported wallet'}

  const now=Date.now()
  const record:RelayRecord={
    kind:params.kind,
    wallet:params.wallet,
    origin:params.origin,
    claimHash:params.claimHash,
    createdAt:now,
    expiresAt:now+RELAY_TTL_SECONDS*1000,
  }
  const created=await backend.setIfAbsent(KEY_PREFIX+params.requestId,JSON.stringify(record),RELAY_TTL_SECONDS)
  if(!created)return {ok:false,status:409,error:'Request identifier already exists'}
  return {ok:true,expiresAt:record.expiresAt}
}

export async function depositRelayCallback(
  params:{requestId:unknown;origin:string;payload:Record<string,unknown>},
  backendOverride?:RelayBackend
):Promise<{ok:true;kind:RelayKind;wallet:RelayWallet}|{ok:false;status:number;error:string}>{
  const backend=resolveBackend(backendOverride)
  if(!backend)return {ok:false,status:503,error:'Cross-browser relay not configured'}
  if(!validateRequestId(params.requestId))return {ok:false,status:400,error:'Invalid request identifier'}
  const callback=validateCallbackInput(params.payload)
  if(!callback)return {ok:false,status:400,error:'Invalid encrypted callback payload'}

  const key=KEY_PREFIX+params.requestId
  const raw=await backend.get(key)
  if(!raw)return {ok:false,status:404,error:'Wallet request expired or not found'}
  const record=JSON.parse(raw) as RelayRecord
  if(record.origin!==params.origin)return {ok:false,status:403,error:'Origin mismatch'}
  if(Date.now()>=record.expiresAt)return {ok:false,status:410,error:'Wallet request expired'}
  if(record.callback)return {ok:false,status:409,error:'Callback already deposited'}

  const remainingSeconds=Math.max(1,Math.ceil((record.expiresAt-Date.now())/1000))
  const updated:RelayRecord={...record,callback}
  await backend.set(key,JSON.stringify(updated),remainingSeconds)
  return {ok:true,kind:record.kind,wallet:record.wallet}
}

export async function claimRelayCallback(
  params:{requestId:unknown;claimToken:unknown;origin:string},
  backendOverride?:RelayBackend
):Promise<
  | {ok:true;status:'pending'}
  | {ok:true;status:'ready';kind:RelayKind;wallet:RelayWallet;callback:EncryptedCallbackPayload}
  | {ok:false;status:number;error:string}
>{
  const backend=resolveBackend(backendOverride)
  if(!backend)return {ok:false,status:503,error:'Cross-browser relay not configured'}
  if(!validateRequestId(params.requestId))return {ok:false,status:400,error:'Invalid request identifier'}
  if(typeof params.claimToken!=='string'||params.claimToken.length<32||params.claimToken.length>128){
    return {ok:false,status:400,error:'Invalid claim token'}
  }

  const key=KEY_PREFIX+params.requestId
  const raw=await backend.get(key)
  if(!raw)return {ok:false,status:404,error:'Wallet request expired or already consumed'}
  const record=JSON.parse(raw) as RelayRecord
  if(record.origin!==params.origin)return {ok:false,status:403,error:'Origin mismatch'}
  if(Date.now()>=record.expiresAt)return {ok:false,status:410,error:'Wallet request expired'}
  if(!safeHexEqual(sha256Hex(params.claimToken),record.claimHash)){
    return {ok:false,status:403,error:'Invalid session claim'}
  }
  if(!record.callback){
    return {ok:true,status:'pending'}
  }

  // Atomic one-time consumption
  const consumedRaw=await backend.getDel(key)
  if(!consumedRaw)return {ok:false,status:404,error:'Wallet callback already consumed'}
  const consumed=JSON.parse(consumedRaw) as RelayRecord
  if(!consumed.callback)return {ok:false,status:404,error:'Wallet callback unavailable'}
  return {ok:true,status:'ready',kind:consumed.kind,wallet:consumed.wallet,callback:consumed.callback}
}
