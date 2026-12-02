import {Keypair} from '@solana/web3.js'
import {Side} from '@ellipsis-labs/rise'
import {phoenix, direction} from '../src/venues/phoenix'
import {jupiter,request,type Build} from '../src/venues/jupiter'
import {compile,inspect,simulate} from '../src/transactions/inspect'
import {readRpc} from '../src/rpc/read'
import {setTimeout as pause} from 'node:timers/promises'

const env=process.env
const owner=env.PROBE_OWNER || Keypair.generate().publicKey.toBase58()
const market=env.PROBE_SYMBOL || 'BTC'
const secrets=[env.JUPITER_API_KEY,env.HELIUS_RPC_URL,env.SPONSORED_RPC_URL].filter((s):s is string=>!!s)
function record(check:string,stage:string,value:unknown){
  let line=JSON.stringify({at:new Date().toISOString(),check,stage,value},(k,v)=>k==='context'?'[execution context redacted]':typeof v==='bigint'?v.toString():v)
  for(const secret of secrets) line=line.replaceAll(secret,'[redacted]')
  console.log(line)
}
async function check<T>(name:string,stage:string,fn:()=>Promise<T>){
  try{const result=await fn();record(name,stage,result);return result}
  catch(e){record(name,'failed',e instanceof Error?{message:e.message,cause:String(e.cause??'')}:String(e))}
}
const realFetch=globalThis.fetch
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input))
  const res=await realFetch(input,{...init,signal:init?.signal??AbortSignal.timeout(20000)})
  if(['perp-api.phoenix.trade','api.jup.ag'].includes(url.hostname)){
    const raw=await res.clone().text()
    // Execution contexts may be opaque. Keep the original wire text only for reads.
    if((init?.method??'GET').toUpperCase()==='GET') record(url.pathname+url.search,'http',{status:res.status,body:raw})
  }
  return res
}
record('configuration','metadata',{owner,ownerSource:env.PROBE_OWNER?'supplied':'ephemeral unfunded',market,jupiterKey:!!env.JUPITER_API_KEY,rpcConfigured:!!(env.HELIUS_RPC_URL||env.SPONSORED_RPC_URL)})
const ph=phoenix()
await check('Phoenix snapshot','read',ph.snapshot)
await check('Phoenix markets','read',ph.markets)
await check('Phoenix book','read',()=>ph.book(market))
const trader=await check('Phoenix trader','read',()=>ph.trader(owner))
if(trader) record('Phoenix positions','normalized',trader.snapshot.subaccounts.flatMap(s=>s.positions.map(p=>({
  authority:owner,subaccount:s.subaccountIndex,symbol:p.symbol,signedBaseLots:p.basePositionLots,direction:direction(BigInt(p.basePositionLots)),entryTicks:p.entryPriceTicks,entryUsd:p.entryPriceUsd,slot:trader.slot,margin:s.margin??null,marginError:s.marginError
}))))
const block=await check('RPC latest blockhash','read',()=>readRpc(c=>c.getLatestBlockhash(),row=>record('RPC latest blockhash provider','transport',row)))
async function wire(name:string,data:string){
  await check(name+' inspection','inspected',async()=>inspect(data))
  const result=await check(name+' RPC','simulation-response',()=>readRpc(c=>simulate(c,data),row=>record(name+' provider','transport',row)))
  if(result)record(name,result.value.err?'simulation-failed':'simulated',result.value.err)
}
const size=env.PROBE_BASE_UNITS||'0.001'
for(const [name,builder] of [
  ['registration',()=>ph.register(owner)],
  ['open long',()=>ph.order(owner,market,size,Side.Bid,false)],
  ['reduce long',()=>ph.order(owner,market,size,Side.Ask,true)]
] as const){
  const ix=await check('Phoenix '+name,'instruction-built',builder)
  if(ix && block){const data=await check(name,'unsigned',async()=>compile(owner,block.blockhash,ix));if(data) await wire(name,data)}
}
const delay=()=>pause(2200)
await check('Jupiter status','read',()=>request('/trading-status'))
let selected=env.PROBE_MARKET_ID
for(const [category,provider] of [['crypto',undefined],['economics',undefined],['crypto','bisonfi']] as const){
  await delay()
  const page=await check('Jupiter '+(provider||category),'read',()=>jupiter.events(category,provider))
  if(!selected && category==='crypto') selected=page?.data.flatMap(e=>e.markets??[]).find(m=>m.status==='open')?.marketId
}
await delay()
await check('Jupiter positions','read',()=>jupiter.positions(owner))
async function build(name:string,fn:()=>Promise<Build>){
  await delay()
  const res=await check(name,'build-response',fn)
  if(res?.transaction){record(name,'unsigned',{bytes:Buffer.from(res.transaction,'base64').length});await wire(name,res.transaction)}
  else if(res) record(name,'blocked','Venue returned no transaction')
}
if(selected){
  await delay()
  await check('Jupiter book '+selected,'read',()=>jupiter.book(selected))
  await build('Jupiter buy '+selected,()=>jupiter.buy(owner,selected!,true,5000000n))
}else record('Jupiter buy','blocked','No open market discovered or supplied')
if(env.PROBE_SELL_POSITION) await build('Jupiter sell',()=>jupiter.sell(owner,env.PROBE_SELL_POSITION!))
else record('Jupiter sell','blocked','Supply an owned position public key')
if(env.PROBE_CLAIM_POSITION) await build('Jupiter claim',()=>jupiter.claim(owner,env.PROBE_CLAIM_POSITION!))
else record('Jupiter claim','blocked','Supply a resolved, claimable standard position public key')


