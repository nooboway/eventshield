import {Connection} from '@solana/web3.js'

export function rpcProviders(){
  return [
    ['helius-configured',process.env.HELIUS_RPC_URL],
    ['orbitflare-configured',process.env.ORBITFLARE_RPC_URL],
    ['fallback-configured',process.env.SPONSORED_RPC_URL],
  ].filter((entry):entry is [string,string]=>!!entry[1])
}
const mainnet='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
export async function readRpc<T>(op:(c:Connection)=>Promise<T>, audit?:(row:{provider:string;hostname:string;at:string;status:number})=>void, only?:string):Promise<T>{
  const providers=rpcProviders().filter(([label])=>!only||only===label)
  const failures:string[]=[]
  for(const [provider,url] of providers){
    try{
      const connection=new Connection(url,{commitment:'confirmed',disableRetryOnRateLimit:true,fetch:async(input,init)=>{
        const response=await fetch(input,{...init,signal:AbortSignal.timeout(15000)})
        audit?.({provider,hostname:new URL(url).hostname,at:new Date().toISOString(),status:response.status})
        return response
      }})
      if(await connection.getGenesisHash()!==mainnet){
        failures.push(provider+' returned a non-mainnet genesis hash')
        continue
      }
      return await op(connection)
    }catch{failures.push(provider+' RPC check failed')}
  }
  throw Error(failures.join(' | ')||'No matching RPC provider configured')
}
export function submissionRpc(){
  const endpoint=process.env.HELIUS_RPC_URL
  if(!endpoint)throw Error('Submission RPC unavailable')
  return new Connection(endpoint,'confirmed')
}

