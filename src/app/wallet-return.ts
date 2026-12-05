import nacl from 'tweetnacl'
import bs58 from 'bs58'
import type {WalletName} from './wallet-link'

const pendingKey='eventshield:wallet-return:v1'
export function cancelReturn(){localStorage.removeItem(pendingKey)}
export function connectUrl(name:WalletName){
 const pair=nacl.box.keyPair(),state=bs58.encode(nacl.randomBytes(24))
 const redirect=new URL(location.pathname,location.origin)
 redirect.searchParams.set('wallet_return',state)
 localStorage.setItem(pendingKey,JSON.stringify({name,state,secret:bs58.encode(pair.secretKey),until:Date.now()+120000,hash:location.hash}))
 const url=new URL(name==='Phantom'?'https://phantom.com/ul/v1/connect':'https://solflare.com/ul/v1/connect')
 url.search=new URLSearchParams({app_url:location.origin,redirect_link:redirect.href,cluster:'mainnet-beta',dapp_encryption_public_key:bs58.encode(pair.publicKey)}).toString()
 return url.href
}
export function consumeReturn(){
 const url=new URL(location.href),state=url.searchParams.get('wallet_return')
 if(!state){
  const previous=localStorage.getItem(pendingKey)
  if(previous&&JSON.parse(previous).until<=Date.now())cancelReturn()
  return null
 }
 history.replaceState(null,'',url.pathname)
 const pending=JSON.parse(localStorage.getItem(pendingKey)??'null')
 if(!pending||pending.state!==state||Date.now()>pending.until)throw Error('This request expired or opened in another browser. Connect again in the original browser.')
 cancelReturn()
 if(/^#[a-z]+$/.test(pending.hash))history.replaceState(null,'',url.pathname+pending.hash)
 if(url.searchParams.has('errorCode'))throw Error('Wallet connection cancelled or declined.')
 const bytes=(key:string)=>bs58.decode(url.searchParams.get(key)??'')
 const payload=nacl.box.open(bytes('data'),bytes('nonce'),bytes(pending.name.toLowerCase()+'_encryption_public_key'),bs58.decode(pending.secret))
 if(!payload)throw Error('Could not verify the wallet response.')
 const data=JSON.parse(new TextDecoder().decode(payload))
 if(typeof data.session!=='string'||!data.session||bs58.decode(data.public_key).length!==32)throw Error('Wallet returned an invalid account.')
 // This transport shares only an address. Never retain signing-session credentials.
 return {name:String(pending.name),address:String(data.public_key)}
}
