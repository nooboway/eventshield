// These venue lifecycle fixtures exercise the underlying workflows in isolation.
vi.mock('./step1',()=>({permitsApproval:()=>true}))
import {createHash,randomBytes} from 'node:crypto'
import {Connection,Keypair,PublicKey,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import {afterEach,expect,it,vi} from 'vitest'
import {keeperSale} from './keeper-sale'
import {prediction,mint,token,associated,system,ata,type Review} from './order-identity'
import {recoveryStore} from '../product/receipts'
import {reconcileKeeperSale} from '../product/keeper-sale'
afterEach(()=>vi.unstubAllEnvs())
it('prepares and recovers a keeper sale without booking proceeds at creation',async()=>{
 const key=()=>Keypair.generate().publicKey.toString(),owner=key(),auth=Keypair.generate(),position=key(),order=key(),market='fixture-key',external='external'
 const vault=PublicKey.findProgramAddressSync([Buffer.from('vault'),new PublicKey(mint).toBuffer()],new PublicKey(prediction))[0].toString()
 const accounts=[owner,owner,auth.publicKey.toString(),vault,position,order,key(),ata(owner),mint,ata(order),token,associated,system]
 const pk=(s:string)=>new PublicKey(s).toBuffer(),disc=(s:string)=>createHash('sha256').update(s).digest().subarray(0,8)
 const u64=(n:number)=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b}
 const str=(s:string)=>{const b=Buffer.alloc(4);b.writeUInt32LE(s.length);return Buffer.concat([b,Buffer.from(s)])}
 const flags=Buffer.from([1,0]),qty=1000000,price=650000
 const data=Buffer.concat([disc('global:create_order2'),str(external),str(market),flags,u64(qty),u64(price),u64(0),Buffer.alloc(3)])
 const blockhash=key()
 const ix=new TransactionInstruction({programId:new PublicKey(prediction),data,keys:accounts.map((s,i)=>({pubkey:new PublicKey(s),isSigner:i<3,isWritable:[0,1,4,5,9].includes(i)}))})
 const tx=new VersionedTransaction(new TransactionMessage({payerKey:new PublicKey(owner),recentBlockhash:blockhash,instructions:[ix]}).compileToV0Message())
 tx.sign([auth])
 const ord=Buffer.concat([disc('account:Order'),pk(owner),pk(position),Buffer.from([0]),str(market),flags,u64(0),u64(qty),u64(price)])
 const pos=(open:number)=>Buffer.concat([disc('account:Position'),pk(owner),str(market),flags,Buffer.alloc(16),u64(qty),u64(1),Buffer.from([open,0,0,0]),Buffer.alloc(25),Buffer.from([1]),pk(owner)])
 const custody=Buffer.alloc(165);pk(mint).copy(custody);pk(order).copy(custody,32);custody[108]=1
 const effect=(address:string,program:string,before:Buffer|null,after:Buffer,pre:number|null,post:number)=>({address,beforeProgram:before?program:null,afterProgram:program,beforeData:before?.toString('base64')??null,afterData:after.toString('base64'),beforeLamports:pre,afterLamports:post,postStateReturned:true})
 const effects=[effect(owner,system,Buffer.alloc(0),Buffer.alloc(0),10000,9700),effect(position,prediction,pos(0),pos(1),100,100),effect(order,prediction,null,ord,null,100),effect(ata(order),token,null,custody,null,100)]
 const r={instructions:[{program:prediction,accounts,data:data.toString('hex')}],innerInstructions:[{index:0,instructions:[order,ata(order)].map(newAccount=>({programId:new PublicKey(system),parsed:{type:'createAccount',info:{newAccount,source:owner,lamports:100,owner:newAccount===order?prediction:token}}}))}],effects,preSlot:1,simulationSlot:1,feePayer:owner,requiredSigners:[owner,auth.publicKey.toString()]} as unknown as Review
 const o={userPubkey:owner,orderPubkey:order,positionPubkey:position,marketId:'M',marketIdHash:market,isYes:true,isBuy:false,contractsMicro:String(qty),minSellPriceUsd:String(price),externalOrderId:external}
 const build={order:o,execution:{endpoint:'/prediction/v1/execute',context:'fixture'},txMeta:{blockhash,lastValidBlockHeight:20},transaction:Buffer.from(tx.serialize()).toString('base64')}
 const c={getFeeForMessage:async()=>({value:100}),getBlockHeight:async()=>10,getMinimumBalanceForRentExemption:async()=>100} as unknown as Connection
 const holding={marketId:'M',isYes:true,sellPriceUsd:String(price),contractsMicro:String(qty)}
 vi.stubEnv('JUPITER_VERIFIED_PREDICTION_PROGRAMS',prediction)
 vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','true');vi.stubEnv('EVENTSHIELD_APPROVAL_SECRET',randomBytes(32).toString('base64'))
 const inspect=()=>keeperSale(c,r,build,owner,position,holding)
 const sale=await inspect();expect(sale.reasons).toEqual([]);expect(sale.proceedsMicro).toBeNull()
 const a=sale.approval!
 const records=new Map<string,string>()
 const storage:Storage={clear:()=>records.clear(),removeItem:k=>{records.delete(k)},get length(){return records.size},setItem:(k:string,v:string)=>records.set(k,v),getItem:(k:string)=>records.get(k)??null,key:(i:number)=>Array.from(records.keys())[i]}
 recoveryStore(storage).persist({...a,wire:tx.serialize(),submission:'venue',association:{...a.association,workflow:'sale',isYes:true,blockhash}},'unknown')
 const receipt=recoveryStore(storage).list(owner)[0]
 expect(receipt.order).toBe(order);expect(receipt.association?.position).toBe(position)
 const id={owner,order,position,market:'M',isYes:true}
 const h={data:[{...o,ownerPubkey:owner,eventType:'order_filled',netProceedsUsd:'630000'}],pagination:{hasNext:false}}
 expect(reconcileKeeperSale(id,'created',h,undefined).realizedProceedsMicro).toBeNull()
 expect(reconcileKeeperSale(id,'filled',h,{...holding,pubkey:position,ownerPubkey:owner,contractsMicro:'0'}).complete).toBe(true)
 o.isYes=false;expect((await inspect()).approval).toBeNull();o.isYes=true
 effects[0].afterLamports--;expect((await inspect()).approval).toBeNull()
})
