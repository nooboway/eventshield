import {decimal} from '../risk/engine'
import {cached} from './cache'
const minute=60000,day=86400000
type Candle=[number,string,string,string,string,string,number,...unknown[]]
type Load=(interval:'1m'|'1d',from:number,end:number)=>Promise<Candle[]>
const binance:Load=(interval,from,end)=>cached('BTCUSDT/'+interval+'/'+from+'/'+end,3_600_000,async()=>{
 const params=new URLSearchParams({symbol:'BTCUSDT',interval,startTime:String(from),endTime:String(end-1),limit:'1000'})
 const res=await fetch('https://data-api.binance.vision/api/v3/klines?'+params,{signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Error('Binance HTTP '+res.status)
 return res.json()
})
export function observationWindow(rules:string){
 const match=rules.match(/between ([A-Za-z]+ \d+, \d{4}, \d\d:\d\d) and ([A-Za-z]+ \d+, \d{4}, \d\d:\d\d) in the ET timezone/)
 if(!match)return null
 function eastern(text:string){
  const guess=Date.parse(text+' UTC')
  for(const shift of [4,5]){
   const t=guess+shift*3600000
   const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(t)
   const p=Object.fromEntries(parts.map(x=>[x.type,x.value]))
   if(p.month+' '+p.day+', '+p.year+', '+p.hour+':'+p.minute===text)return t
  }
  throw Error('Invalid Eastern observation time')
 }
 return {start:eastern(match[1]),end:eastern(match[2])+minute}
}
export async function verifyHistory(start:number,cutoff:number,threshold:bigint,down:boolean,load:Load=binance){
 const info={source:'Binance',symbol:'BTCUSDT',start,cutoff,threshold:String(threshold),comparison:down?'low <= threshold':'high >= threshold',verifiedAt:Date.now()}
 async function range(from:number,end:number,step:number):Promise<boolean>{
  while(from<end){
   const stop=Math.min(end,from+1000*step)
   const rows=await load(step===day?'1d':'1m',from,stop)
   if(!Array.isArray(rows)||rows.length!==(stop-from)/step)throw Error('Incomplete candle coverage')
   for(const row of rows){
    if(row[0]!==from||row[6]!==from+step-1)throw Error('Candle time discontinuity')
    const high=decimal(row[2],8),low=decimal(row[3],8)
    const opening=decimal(row[1],8),closing=decimal(row[4],8)
    if(low<=0n||high<low||opening<low||opening>high||closing<low||closing>high)throw Error('Invalid candle range')
    if(down?low<=threshold*100n:high>=threshold*100n){
     if(step===minute||await range(from,from+day,minute))return true
     throw Error('Daily and minute extremes disagree')
    }
    from+=step
   }
  }
  return false
 }
 try{
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(cutoff)||start%minute||cutoff%minute||start>=cutoff||cutoff>Date.now()||threshold<=0n)throw Error('Invalid completed-minute interval')
  const first=Math.min(cutoff,Math.ceil(start/day)*day),last=Math.max(first,Math.floor(cutoff/day)*day)
  const hit=await range(start,first,minute)||await range(first,last,day)||await range(last,cutoff,minute)
  return {...info,state:hit?'prior_touch_verified':'no_prior_touch_verified',complete:!hit,reason:null}
 }catch(e){return {...info,state:'unknown',complete:false,reason:e instanceof Error?e.message:'History unavailable'}}
}

