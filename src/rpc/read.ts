import {Connection} from '@solana/web3.js'
export async function readRpc<T>(op:(c:Connection)=>Promise<T>, audit?:(row:{provider:string;hostname:string;at:string;status:number})=>void):Promise<T>{
  const urls=[process.env.HELIUS_RPC_URL,process.env.SPONSORED_RPC_URL].filter((x):x is string=>!!x)
  if(!urls.length) throw Error('No Helius or sponsored RPC configured')
  const errors:string[]=[]
  for(const url of urls){
    try{return await op(new Connection(url,{commitment:'confirmed',disableRetryOnRateLimit:true,fetch:async(input,init)=>{const res=await fetch(input,{...init,signal:AbortSignal.timeout(15000)});audit?.({provider:url===process.env.HELIUS_RPC_URL?'helius-configured':'fallback-configured',hostname:new URL(url).hostname,at:new Date().toISOString(),status:res.status});return res}}))}
    catch(e){errors.push(String(e).replaceAll(url,'[RPC]'))}
  }
  throw Error(errors.join(' | '))
}


export function submissionRpc(){
  const endpoint=process.env.HELIUS_RPC_URL
  if(!endpoint)throw Error('Submission RPC unavailable')
  return new Connection(endpoint,'confirmed')
}
