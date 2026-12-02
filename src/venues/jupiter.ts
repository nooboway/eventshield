import {reserveJupiterRequest} from './rate-limit'
import {parse} from 'lossless-json'
import type {EventMarket} from '../domain/types'
export type Category = 'economics' | 'crypto'
export interface Build { transaction?:string; execution?:{context?:unknown}; [key:string]:unknown }
export interface PredictionVenueAdapter {
  events(category:Category,provider?:string):Promise<{data:Array<{eventId:string;markets:Omit<EventMarket,'eventId'>[]}>}>
  book(id:string):Promise<{yes:string[][];no:string[][]}>
  positions(owner:string):Promise<unknown>
  buy(owner:string,id:string,isYes:boolean,depositMicroUsdc:bigint):Promise<Build>
  sell(owner:string,position:string):Promise<Build>
  claim(owner:string,position:string):Promise<Build>
}
export const base='https://api.jup.ag/prediction/v1'
const instance=globalThis as typeof globalThis & {eventShieldJupiterReads?:Map<string,Promise<unknown>>}
const inFlight=instance.eventShieldJupiterReads??=new Map()
export function request<T>(path:string,method='GET',payload?:object):Promise<T>{
  if(method!=='GET')return perform<T>(path,method,payload)
  const pending=inFlight.get(path)
  if(pending)return pending as Promise<T>
  const read=perform<T>(path,method,payload).finally(()=>inFlight.delete(path))
  inFlight.set(path,read)
  return read
}
async function perform<T>(path:string,method:string,payload?:object):Promise<T>{
  const key=process.env.JUPITER_API_KEY
  const send=async()=>{await reserveJupiterRequest();return fetch(base+path,{method,cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{'content-type':'application/json',...(key?{'x-api-key':key}:{})},body:JSON.stringify(payload)})}
  let res=await send()
  if(method==='GET'&&res.status===429){
    const retry=res.headers.get('retry-after')
    const seconds=retry===null?1:Number(retry)
    const ms=Number.isFinite(seconds)?seconds*1000:Date.parse(retry!)-Date.now()
    if(ms>=0&&ms<=3000){await new Promise(resolve=>setTimeout(resolve,ms));res=await send()}
  }
  const raw=await res.text()
  if(!res.ok) throw Error(method+' '+path+' HTTP '+res.status+' '+raw)
  return parse(raw,undefined,(lexeme:string)=>lexeme) as T
}
const id=encodeURIComponent
export const jupiter:PredictionVenueAdapter={
  events:(category,provider)=>request('/events?'+new URLSearchParams({category,includeMarkets:'true',start:'0',end:'2',...(provider?{provider}:{})})),
  book:market=>request('/orderbook/'+id(market)),
  positions:owner=>request('/positions?ownerPubkey='+id(owner)),
  buy:(owner,market,isYes,amount)=>request('/orders','POST',{ownerPubkey:owner,marketId:market,isYes,isBuy:true,depositAmount:amount.toString(),depositMint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'}),
  sell:(owner,position)=>request('/positions/'+id(position),'DELETE',{ownerPubkey:owner}),
  claim:(owner,position)=>request('/positions/'+id(position)+'/claim','POST',{ownerPubkey:owner})
}





