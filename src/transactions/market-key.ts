import {createHash} from 'node:crypto'
import {Connection,PublicKey} from '@solana/web3.js'
import {request} from '../venues/jupiter'
import {prediction} from './order-identity'

const discriminator=createHash('sha256').update('account:Position').digest().subarray(0,8)
interface IndexedPosition {pubkey:string;ownerPubkey:string;marketId:string;marketIdHash:string;isYes:boolean}
export async function verifyMarketKey(c:Connection,id:string,key:string,owner:string){
 if(!/^[0-9a-f]{32}$/.test(key))throw Error('Unsupported Prediction market key')
 const pins=JSON.parse(process.env.JUPITER_VERIFIED_MARKET_HASHES??'{}')
 if(Object.hasOwn(pins,id)&&pins[id]!==key)throw Error('Configured market identity conflicts with transaction')
 // Position prefix: discriminator, owner, Borsh string (u32 length + UTF-8), side.
 const prefix=Buffer.concat([Buffer.from([32,0,0,0]),Buffer.from(key)])
 const program=new PublicKey(prediction)
 const result=await c.getProgramAccounts(program,{commitment:'finalized',withContext:true,
  dataSlice:{offset:0,length:77},filters:[
   {memcmp:{offset:0,bytes:discriminator.toString('base64'),encoding:'base64'}},
   {memcmp:{offset:40,bytes:prefix.toString('base64'),encoding:'base64'}}]})
 const witnesses:{address:string;owner:string}[]=[]
 for(const row of result.value.slice(0,12)){
  const data=row.account.data
  if(!row.account.owner.equals(program)||row.account.executable||data.length!==77||
     !data.subarray(0,8).equals(discriminator)||!data.subarray(40,76).equals(prefix)||data[76]>1)throw Error('Invalid finalized Position prefix')
  const address=row.pubkey.toBase58(),holder=new PublicKey(data.subarray(8,40)).toBase58()
  if(holder===owner||witnesses.some(w=>w.owner===holder))continue
  const indexed=await request<IndexedPosition>('/positions/'+address)
  if(indexed.pubkey!==address||indexed.ownerPubkey!==holder||indexed.isYes!==Boolean(data[76])||
     indexed.marketIdHash!==key||indexed.marketId!==id)throw Error('Historical Jupiter position identifies a different market or holder')
  witnesses.push({address,owner:holder})
  if(witnesses.length===2)return {marketId:id,marketKey:key,finalizedSlot:result.context.slot,witnesses}
 }
 throw Error('Two independent finalized position holders unavailable')
}
