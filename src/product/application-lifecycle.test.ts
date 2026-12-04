// These venue lifecycle fixtures exercise the underlying workflows in isolation.
vi.mock('../transactions/step1',()=>({permitsApproval:()=>true}))
import {decodeSignature} from './signature'
import {afterEach,expect,it,vi} from 'vitest'
import {randomBytes} from 'node:crypto'
import {Connection,Keypair,PublicKey,TransactionInstruction,TransactionMessage,VersionedTransaction,SystemProgram} from '@solana/web3.js'
import type {Wallet} from '@wallet-standard/base'
import {POST as preparePerp} from '../app/api/prepare-perp/route'
import {POST as prepare} from '../app/api/prepare/route'
import {POST as submit,GET as gate} from '../app/api/execution/route'
import {GET as reconcile} from '../app/api/reconcile/route'
import {authorizeIntent} from './signing'
import {recoveryStore} from './receipts'
const fake=vi.hoisted(()=>({rpc:vi.fn(),venue:vi.fn(),buy:vi.fn(),claim:vi.fn(),trader:vi.fn(),analysis:vi.fn(),markets:vi.fn(),order:vi.fn()}))
vi.mock('../rpc/read',()=>({submissionRpc:()=>fake.rpc(),readRpc:(op:(c:unknown)=>unknown)=>op(fake.rpc())}))
vi.mock('../venues/jupiter',()=>({request:fake.venue,jupiter:{buy:fake.buy,claim:fake.claim,positions:()=>fake.venue('/positions?fixture')}}))
vi.mock('../venues/phoenix',()=>({phoenix:()=>({trader:fake.trader,order:fake.order,markets:fake.markets})}))
vi.mock('./analysis',()=>({analysis:fake.analysis}))
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals()})
const post=(url:string,b:unknown)=>new Request('http://fixture/'+url,{method:'POST',headers:{host:'fixture',origin:'http://fixture','content-type':'application/json'},body:JSON.stringify(b)})
it.each(['existing','open','declined'])('executes the %s lifecycle through HTTP handlers',async(mode)=>{
 vi.stubGlobal('fetch',()=>{throw Error('Network forbidden in fixture')})
 vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','true');vi.stubEnv('EVENTSHIELD_APPROVAL_SECRET',randomBytes(32).toString('base64'))
 vi.stubEnv('HELIUS_RPC_URL','http://127.0.0.1:1');vi.stubEnv('VERCEL','')
 const key=()=>Keypair.generate().publicKey
 const walletKey=Keypair.generate(),payer=walletKey.publicKey,owner=payer.toBase58(),order=key(),position=key(),custody=key(),source=key(),dest=key(),program=key()
 const mint=new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'),token=new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
 vi.stubEnv('JUPITER_VERIFIED_ESCROW_AUTHORITIES',custody.toBase58())
 const ix=new TransactionInstruction({programId:program,keys:[order,position,custody,source,dest,mint,token].map(pubkey=>({pubkey,isSigner:false,isWritable:pubkey.equals(source)||pubkey.equals(dest)||pubkey.equals(position)})),data:Buffer.from([1])})
 const msg=new TransactionMessage({payerKey:payer,recentBlockhash:key().toBase58(),instructions:[ix]}).compileToV0Message()
 const tx=new VersionedTransaction(msg)
 let exiting=false
 const account=(k:PublicKey,after:boolean)=>{
   if(k.equals(position))return {owner:program,data:Buffer.from([1]),lamports:1000}
   if(k.equals(payer))return {owner:SystemProgram.programId,data:Buffer.alloc(0),lamports:after?(exiting?9996000:9995000):10000000}
   if(exiting)after=!after
   const b=Buffer.alloc(165);mint.toBuffer().copy(b);(k.equals(dest)?custody:payer).toBuffer().copy(b,32);b[108]=1
   b.writeBigUInt64LE((k.equals(dest)===after)?5000000n:0n,64)
   return {owner:token,data:b,lamports:1488440}
 }
 const rpc={getAccountInfo:async()=>({owner:program}),getLatestBlockhash:async()=>({blockhash:key().toBase58(),lastValidBlockHeight:20}),getBlockHeight:async()=>5,getFeeForMessage:async()=>({value:5000}),getBalanceAndContext:async()=>({value:10000000}),
 getParsedTokenAccountsByOwner:async()=>({context:{slot:1},value:[{account:{data:{parsed:{info:{owner,mint:String(mint),state:'initialized',tokenAmount:{amount:'5000000'}}}}}}]}),
 getMinimumBalanceForRentExemption:async()=>1488440,
 getMultipleAccountsInfoAndContext:async(keys:PublicKey[])=>({context:{slot:1},value:keys[0].equals(custody)?[{owner:program},{owner:program},{executable:true}]:keys.map(k=>account(k,false))}),
 simulateTransaction:async(_:unknown,c:{accounts:{addresses:string[]}})=>({context:{slot:1},value:{err:null,accounts:c.accounts.addresses.map(address=>{if(exiting&&address===String(position))return null;const a=account(new PublicKey(address),true);return {...a,owner:String(a.owner),data:[a.data.toString('base64'),'base64']}}),
 innerInstructions:[{index:0,instructions:[{programId:token,parsed:{type:'transferChecked',info:{authority:exiting?String(custody):owner,mint:String(mint),destination:String(exiting?source:dest),source:String(exiting?dest:source),tokenAmount:{amount:'5000000'}}}}]}]}}),
 getSignatureStatuses:async()=>({value:[{confirmationStatus:'confirmed',err:null}]})}
 fake.rpc.mockReturnValue(rpc)
 fake.trader.mockResolvedValue({slot:1,snapshot:{subaccounts:[{subaccountIndex:0,positions:[{symbol:'BTC',basePositionLots:'100',basePositionUnits:'0.01'}]}]}})
 fake.analysis.mockResolvedValue({result:{suitable:true},loss:10000000n,ref:{price:'1000'},plan:{cost:5000000n,desiredNetPayout:5000000n,fees:0n},market:{marketId:'M'},side:'YES'})
 const identities={ownerPubkey:owner,marketId:'M',positionPubkey:String(position),orderPubkey:String(order),isYes:true,isBuy:true}
 fake.buy.mockResolvedValue({transaction:Buffer.from(tx.serialize()).toString('base64'),txMeta:{blockhash:msg.recentBlockhash,lastValidBlockHeight:'20'},order:{...identities,depositMint:String(mint),depositAmount:'5000000',contractsMicro:'10000000',requiredSigners:[owner]}})
 let terminal=false
 fake.venue.mockImplementation(async(path:string)=>{
   if(path==='/trading-status')return {trading_active:true}
   if(path.startsWith('/orders/status/'))return {status:terminal?'filled':'partiallyfilled'}
   if(path.startsWith('/positions?'))return {data:[{...identities,contractsMicro:exiting?'5000000':'10000000',claimable:exiting,openOrders:terminal?'0':'1'}]}
   if(path.startsWith('/history?'))return {data:[{...identities,eventType:'order_filled',filledContractsMicro:'10000000',totalCostUsd:'5000000',feeUsd:'0'}],pagination:{hasNext:false}}
   throw Error('Unexpected venue path')
 })
 const payload={action:mode==='existing'?'buy':'open-hedge',mode:mode==='existing'?'My wallet':'Simulate',qty:'0.01',side:'long',owner,subaccount:0,expectedLots:'100',id:'M',budget:'5',target:'100',days:'1',fee:'0'}
 const runPrepare=async()=> (await prepare(post('api/prepare',payload))).json()
 vi.stubEnv('JUPITER_VERIFIED_ESCROW_AUTHORITIES','')
 expect((await runPrepare()).approval).toBeNull()
 vi.stubEnv('JUPITER_VERIFIED_ESCROW_AUTHORITIES',custody.toBase58())
 const body=await runPrepare()
 expect(body.approval,JSON.stringify(body)).toBeTruthy()
 const a=body.approval,map=new Map<string,string>()
 const storage:Storage={get length(){return map.size},clear:()=>map.clear(),removeItem:k=>{map.delete(k)},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)}}
 const store=recoveryStore(storage)
 const wallet={accounts:[{address:owner,chains:['solana:mainnet'],features:['solana:signTransaction']}],features:{'solana:signTransaction':{supportedTransactionVersions:[0],signTransaction:async(input:{transaction:Uint8Array})=>{const next=VersionedTransaction.deserialize(input.transaction);next.sign([walletKey]);return [{signedTransaction:next.serialize()}]}}}} as unknown as Wallet

  const transport=vi.fn(async(bytes:Uint8Array)=>{
   const signature=VersionedTransaction.deserialize(bytes).signatures[0]
   expect(store.list(owner).find(r=>r.signatureHex===Buffer.from(signature).toString('hex'))?.state).toBe('signed')
   const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
   let n=BigInt('0x'+Buffer.from(signature).toString('hex')),s=''
   while(n){s=alphabet[Number(n%58n)]+s;n/=58n}
   return '1'.repeat(signature.findIndex(b=>b!==0))+s
 })
 Object.assign(rpc,{sendRawTransaction:transport})
 await authorizeIntent(wallet,{...a,wire:Buffer.from(a.wire,'base64')},{
   authorized:async()=>(await (await gate(new Request('http://fixture/api/execution',{headers:{authorization:'Bearer '+a.review}}))).json()).authorizationAvailable,
   persist:store.persist,submit:async(_,wire)=>{const response=await submit(post('api/execution',{review:a.review,wire:Buffer.from(wire).toString('base64')}));expect(response.status).toBe(200);return decodeSignature((await response.json()).signature)}
 })
 const record=recoveryStore(storage).list(owner)[0]
 expect(record.state).toBe('submitted')
 const url='http://fixture/api/reconcile?'+new URLSearchParams({owner,order:String(order),position:String(position),market:'M',side:'YES',subaccount:'0',signature:record.signatureHex!})
 expect((await (await reconcile(new Request(url))).json()).association.fill).toBeNull()
 terminal=true
 expect((await (await reconcile(new Request(url))).json()).association.fill.contractsMicro).toBe('10000000')
 if(mode==='existing')expect((await (await reconcile(new Request(url))).json()).association.thresholdCoverageBps).toBe('5000')
 expect(()=>store.persist({...a,messageId:'new-message'},'intent')).toThrow('reconciliation')
 expect(transport).toHaveBeenCalledTimes(1)
 if(mode==='existing')return
 fake.markets.mockResolvedValue([{symbol:'BTC',baseLotsDecimals:4}])
 fake.trader.mockResolvedValue({slot:2,snapshot:{subaccounts:[{subaccountIndex:0,positions:[],margin:{withdrawableQuoteCollateral:{ui:'20'}}}]}})
 fake.order.mockResolvedValue({programAddress:'EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih',accounts:[{address:owner,role:3}],data:[1,2]})
 const next=await (await preparePerp(post('api/prepare-perp',{owner,order:String(order),position:String(position),market:'M',side:'long',workflow:'open',qty:'0.01',budget:'5',target:'100',days:'1',fee:'0',reserve:'1'}))).json()
 expect(next.inspection?.approval,JSON.stringify(next)).toBeTruthy()
 expect(Number(next.quantity)).toBe(0.005)
 const leg=next.inspection.approval
 const secondWallet=mode==='declined'?{...wallet,features:{'solana:signTransaction':{supportedTransactionVersions:[0],signTransaction:async()=>{throw Error('User declined')}}}} as unknown as Wallet:wallet
 const second=authorizeIntent(secondWallet,{...leg,wire:Buffer.from(leg.wire,'base64')},{
   authorized:async()=>(await (await gate(new Request('http://fixture/api/execution',{headers:{authorization:'Bearer '+leg.review}}))).json()).authorizationAvailable,
   persist:store.persist,submit:async(_,wire)=>{
     const res=await submit(post('api/execution',{review:leg.review,wire:Buffer.from(wire).toString('base64')}))
     expect(res.status).toBe(200);return decodeSignature((await res.json()).signature)
   }
 })
 if(mode==='declined'){
   await expect(second).rejects.toThrow('User declined')
   expect(transport).toHaveBeenCalledTimes(1)
   expect((await (await reconcile(new Request(url))).json()).association.currentEvent.contractsMicro).toBe('10000000')
   exiting=true
   fake.claim.mockResolvedValue({transaction:a.wire,txMeta:{blockhash:msg.recentBlockhash,lastValidBlockHeight:20}})
   const claim=await (await prepare(post('api/prepare',{owner,action:'claim',position:String(position)}))).json()
   expect(claim.approval,JSON.stringify(claim)).toBeTruthy()
   expect(claim.details.exit.proceedsMicro).toBe('5000000')
   expect(transport).toHaveBeenCalledTimes(1)
 }else{
   await second;expect(transport).toHaveBeenCalledTimes(2)
   fake.trader.mockResolvedValue({slot:3,snapshot:{subaccounts:[{subaccountIndex:0,positions:[{symbol:'BTC',basePositionLots:'50'}]}]}})
   const receipt=recoveryStore(storage).list(owner).find(r=>r.leg===leg.leg)!
   const secondUrl=new URL(url);secondUrl.searchParams.set('signature',receipt.signatureHex!)
   const observed=await (await reconcile(new Request(secondUrl))).json()
   expect(observed.confirmation).toBe('confirmed');expect(observed.association.currentPerp.basePositionLots).toBe('50')
 }
})
