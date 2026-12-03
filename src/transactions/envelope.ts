import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
export type Approval={
 owner:string;digest:string;expires:number;lastValidHeight:number;context?:unknown;source:'rpc'|'jupiter'|'phoenix';delegatedSigner?:string;
 network:'solana:mainnet';venue:'jupiter'|'phoenix';intent:string;order:string;effects:unknown
}
function key(){
 const encoded=process.env.EVENTSHIELD_APPROVAL_SECRET
 if(!encoded||!/^[A-Za-z0-9+/]{43}=$/.test(encoded))return null
 const bytes=Buffer.from(encoded,'base64')
 if(bytes.length!==32||bytes.toString('base64')!==encoded||new Set(bytes).size<16)return null
 return bytes
}
const aad=Buffer.from('EventShield:execution:v1:'+ (process.env.VERCEL_URL??'local'))
export function seal(a:Approval){
 const secret=key()
 if(!secret||!Number.isSafeInteger(a.expires)||a.expires<=Date.now()||a.expires>Date.now()+60000)return null
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv)
 cipher.setAAD(aad)
 return Buffer.concat([iv,cipher.update(JSON.stringify(a)),cipher.final(),cipher.getAuthTag()]).toString('base64url')
}
export function unseal(token:string):Approval|null{
 const secret=key()
 if(!secret||typeof token!=='string'||token.length>32768)return null
 try{
   const b=Buffer.from(token,'base64url')
   if(b.toString('base64url')!==token)return null
   const d=createDecipheriv('aes-256-gcm',secret,b.subarray(0,12))
   d.setAAD(aad);d.setAuthTag(b.subarray(-16))
   const a=JSON.parse(Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString()) as Approval
   return a.network==='solana:mainnet'&&a.expires>Date.now()?a:null
 }catch{return null}
}

