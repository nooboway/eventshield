import {decodeTrader,type Authority} from '@ellipsis-labs/rise'
import {PublicKey,VersionedTransaction} from '@solana/web3.js'
import {readRpc} from '../src/rpc/read'
import {compileMany} from '../src/transactions/inspect'
import {inspectForReview} from '../src/transactions/review'
import {phoenix} from '../src/venues/phoenix'

async function main(){
 if(process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED==='true'||process.env.NEXT_PUBLIC_LIVE_EXECUTION_ENABLED==='true')throw Error('Disable execution first')
 const wallet=new PublicKey(process.env.DAY4_TEST_WALLET_PUBKEY!).toBase58() as Authority


 const response=await fetch('https://perp-api.phoenix.trade/v1/exchange/build-register-ixs',{
   method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(15000),
   body:JSON.stringify({traderAuthority:wallet,txFeePayer:wallet,maxPositions:128})
 })
 if(!response.ok)throw Error('Phoenix build HTTP '+response.status)
 const build=await response.json() as {traderPda:string;traderOnboarder:string;instructions:{programId:string;data:number[];keys:{pubkey:string;isSigner:boolean;isWritable:boolean}[]}[]}
 const ixs=build.instructions.map(ix=>({programAddress:ix.programId,data:ix.data,
   accounts:ix.keys.map(k=>({address:k.pubkey,role:Number(k.isSigner)*2+Number(k.isWritable)}))}))
 console.log(JSON.stringify({onboarder:build.traderOnboarder,trader:build.traderPda,instructions:ixs}))
 for(const deposit of [false,true]){
 const depositIxs=deposit?(await phoenix().deposit(wallet,1000000n)).instructions:[]
 const result=await readRpc(async c=>{
   const block=await c.getLatestBlockhash()
   const wire=compileMany(wallet,block.blockhash,[...ixs,...depositIxs])
   const review=await inspectForReview(c,wire,wallet)
   const trader=review.effects.find(e=>e.address===build.traderPda)?.afterData
   return {deposit,fee:(await c.getFeeForMessage(VersionedTransaction.deserialize(Buffer.from(wire,'base64')).message)).value,
    signers:review.requiredSigners,error:review.simulationError,logs:review.simulationLogs,inner:review.innerInstructions,
    trader:trader?decodeTrader(Buffer.from(trader,'base64')):null,lamports:review.effects.map(e=>({address:e.address,before:e.beforeLamports,after:e.afterLamports})),tokens:review.tokenEffects}
 })
 console.log(JSON.stringify(result,(_,v)=>typeof v==='bigint'?v.toString():v))
 }

}
void main().catch(error=>{console.error(String(error?.message??'Unsigned onboarding probe failed').replace(/https?:\/\/\S+/g,'[endpoint]'));process.exitCode=1})

