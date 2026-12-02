import {Connection} from '@solana/web3.js'
export async function readRpc<T>(op:(c:Connection)=>Promise<T>):Promise<T>{
  const urls=[process.env.HELIUS_RPC_URL,process.env.SPONSORED_RPC_URL].filter((x):x is string=>!!x)
  if(!urls.length) throw Error('No Helius or sponsored RPC configured')
  const errors:string[]=[]
  for(const url of urls){
    try{return await op(new Connection(url,{commitment:'confirmed',disableRetryOnRateLimit:true,fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(15000)})}))}
    catch(e){errors.push(String(e).replaceAll(url,'[RPC]'))}
  }
  throw Error(errors.join(' | '))
}

