import {PublicKey} from '@solana/web3.js'
import {Side} from '@ellipsis-labs/rise'
import {phoenix} from '../../../venues/phoenix'
import {decimal} from '../../../risk/engine'
import {compileMany} from '../../../transactions/inspect'
import {inspectForReview} from '../../../transactions/review'
import {readRpc} from '../../../rpc/read'
export async function POST(req:Request){
 try{
   if(req.headers.get('origin')!==new URL(req.url).origin)return Response.json({error:'Same origin required'},{status:403})
   const b=await req.json(),owner=new PublicKey(b.owner).toBase58(),p=phoenix()
   const state=await p.trader(owner),sub=state.snapshot.subaccounts.find(s=>s.subaccountIndex===0)
   let ixs:Parameters<typeof compileMany>[2],sequence:string[]
   if(b.action==='register'){
     if(sub)throw Error('Already registered')
     ixs=[await p.register(owner)];sequence=['register trader']
   }else if(b.action==='deposit'||b.action==='withdraw'){
     const amount=decimal(String(b.amount))
     if(amount<=0n)throw Error('Positive amount required')
     if(b.action==='withdraw'&&(!sub?.margin?.withdrawableQuoteCollateral||amount>decimal(sub.margin.withdrawableQuoteCollateral.ui)))throw Error('Insufficient verified withdrawable collateral')
     const flow=b.action==='deposit'?await p.deposit(owner,amount):await p.withdraw(owner,amount)
     ixs=flow.instructions;sequence=ixs.map(ix=>Object.entries(flow.named).find(([,v])=>v===ix)?.[0]??'SDK instruction')
     if(!sub&&b.action==='deposit'){ixs=[await p.register(owner),...ixs];sequence.unshift('register trader')}
   }else if(b.action==='reduce'){
     const pos=sub?.positions?.find(r=>r.symbol==='BTC')
     if(!pos||!BigInt(pos.basePositionLots)||!pos.basePositionUnits)throw Error('Open BTC position required')
     ixs=[await p.order(owner,'BTC',pos.basePositionUnits.replace('-',''),BigInt(pos.basePositionLots)>0n?Side.Ask:Side.Bid,true)]
     sequence=['reduce-only BTC close']
   }else throw Error('Unsupported Phoenix action')
   const result=await readRpc(async c=>{
     const hash=await c.getLatestBlockhash('confirmed'),wire=compileMany(owner,hash.blockhash,ixs)
     const details=await inspectForReview(c,wire,owner)
     const denied=b.action==='deposit'&&details.simulationLogs.some(line=>line.includes('Ensure selected trader capability failed: Trader(CapabilityDenied)'))
     const blocker=denied?{code:16385,name:'TraderCapabilityDenied',reason:'Trader lacks DepositCollateral. Verify venue-supported wallet activation before preparing a funded deposit.'}:null
     return {sequence,details,blocker,lastValidBlockHeight:hash.lastValidBlockHeight,fee:await c.getFeeForMessage((await import('@solana/web3.js')).VersionedTransaction.deserialize(Buffer.from(wire,'base64')).message,'confirmed')}
   })
   return Response.json(result,{headers:{'cache-control':'no-store'}})
 }catch(e){return Response.json({error:String(e instanceof Error?e.message:e).replace(/https?:\/\/\S+/g,'[upstream]')},{status:400})}
}


