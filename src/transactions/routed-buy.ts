import {PublicKey,VersionedTransaction,type Connection} from '@solana/web3.js'
import type {Build} from '../venues/jupiter'
import type {BuyTerms} from './buy-terms'
import {ata,associated,compute,inspectIdentity,mint,positionFields,prediction,system,token,type Review} from './order-identity'
import {inspectSignatures} from './signatures'
const usdc='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const swap='JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const manifest='MNFSTqtC93rEfYHB6hF82sKdZpUDFWkViLByLd1k1Ms'
const hex=(s:string)=>new PublicKey(s).toBuffer().toString('hex')
export async function inspectRoutedBuy(c:Connection,r:Review,b:Build,t:BuyTerms,fee:number|null){
 const reasons:string[]=[],o=b.order as Record<string,unknown>
 let debit:bigint|null=null,credit:bigint|null=null,residual:bigint|null=null,rent=0
 try{
  if(o.marketId!==t.marketId||o.userPubkey!==t.owner||o.isYes!==t.isYes||o.isBuy!==true||t.deposit>t.budget)throw Error('Wallet, market, side or budget mismatch')
  const amount=BigInt(String(o.orderCostUsd)),quantity=BigInt(String(o.contractsMicro)),price=BigInt(String(o.maxBuyPriceUsd))
  if(amount<=0n||price<=0n||price>1000000n||quantity<=0n||amount>t.deposit)throw Error('Order funding or price outside bounds')
  const position=String(o.positionPubkey),order=String(o.orderPubkey),marketKey=String(o.marketIdHash)
  inspectIdentity(r,o,{owner:t.owner,marketKey,position,yes:t.isYes,buy:true,quantity:String(quantity),price:String(price),deposit:String(amount)})
  // A market alias from the same build cannot independently resolve the API market.
  const mappings:Record<string,string>=JSON.parse(process.env.JUPITER_VERIFIED_MARKET_HASHES??'{}')
  if(!Object.hasOwn(mappings,t.marketId)||mappings[t.marketId]!==marketKey)reasons.push('Independent market identifier mapping unavailable')
  if(!process.env.JUPITER_VERIFIED_PREDICTION_PROGRAMS?.split(',').map(x=>x.trim()).includes(prediction))reasons.push('Prediction program disabled by configuration')
  const programs=r.instructions.map(i=>i.program)
  if(programs.join()!==[compute,compute,associated,swap,prediction].join()||r.simulationError||r.preSlot!==r.simulationSlot||!r.innerInstructions||r.feePayer!==t.owner||r.requiredSigners.length!==2||!b.execution?.context||inspectSignatures(VersionedTransaction.deserialize(Buffer.from(b.transaction!,'base64'))).some(s=>s.key!==t.owner&&s.status!=='valid'))throw Error('Unverified build, simulation or signer')
  const dest=ata(order),bridge=ata(t.owner)
  if(o.orderAtaPubkey!==dest)throw Error('Order ATA mismatch')
  const movements:{parent:number;authority:string;source:string;destination:string;amount:string}[]=[]
  for(const g of r.innerInstructions)for(const call of g.instructions){
   const program=call.programId.toBase58()
   if('parsed' in call){
    if(program===token&&call.parsed.type==='transfer'){movements.push({parent:g.index,...call.parsed.info});continue}
    const allowed:Record<string,string[]>={[associated]:['create'],[system]:['createAccount'],[token]:['getAccountDataSize','initializeImmutableOwner','initializeAccount3']}
    if(![2,4].includes(g.index)||!allowed[program]?.includes(call.parsed.type))throw Error('Unexpected financial CPI')
   }else if(g.index!==3||![manifest,swap].includes(program))throw Error('Unrecognized routing CPI')
  }
  const [input,output,escrow]=movements
  if(movements.length!==3||input.parent!==3||output.parent!==3||escrow.parent!==4||input.authority!==t.owner||BigInt(input.amount)!==t.deposit||output.destination!==bridge||escrow.authority!==t.owner||escrow.source!==bridge||escrow.destination!==dest||BigInt(escrow.amount)!==amount)throw Error('Unexpected routed transfer')
  const routeMarket=r.effects.find(e=>{
   if(e.beforeProgram!==manifest||e.afterProgram!==manifest)return false
   const vault=(asset:string)=>PublicKey.findProgramAddressSync([Buffer.from('vault'),new PublicKey(e.address).toBuffer(),new PublicKey(asset).toBuffer()],new PublicKey(manifest))[0].toBase58()
   return input.destination===vault(usdc)&&output.source===vault(mint)
  })
  if(!routeMarket||output.authority!==output.source)throw Error('Manifest vault pair is not bound to one routing market')
  const routed=new Map([[input.source,[-t.deposit,usdc,t.owner]],[input.destination,[t.deposit,usdc,input.destination]],[output.source,[-BigInt(output.amount),mint,output.source]]] as const)
  if(routed.size!==3||BigInt(output.amount)<amount)throw Error('Invalid route balance')
  for(const e of r.effects){
   if(!e.postStateReturned||e.afterLamports===null)throw Error('Missing simulated account')
   const data=Buffer.from(e.afterData??'','base64')
   if(e.beforeLamports===null){
    if(![position,order,dest,bridge].includes(e.address)||data.length>1024||await c.getMinimumBalanceForRentExemption(data.length)!==e.afterLamports)throw Error('Unverified initialized account or rent')
    rent+=e.afterLamports
    if(e.address===bridge||e.address===dest){
     const target=e.address===dest?order:t.owner
     const expected=e.address===dest?amount:BigInt(output.amount)-amount
     if(e.afterProgram!==token||data.length!==165||data.subarray(0,32).toString('hex')!==hex(mint)||data.subarray(32,64).toString('hex')!==hex(target)||data.readBigUInt64LE(64)!==expected||data[108]!==1||data.subarray(72,108).some(Boolean)||data.subarray(109).some(Boolean))throw Error('Custody or wallet token post-state mismatch')
     if(e.address===dest)credit=expected
    }else if(e.address===position){
     const p=positionFields(e.afterData!)
     if(e.afterProgram!==prediction||p.owner!==t.owner||p.market!==marketKey||p.side!==Number(t.isYes)||p.contracts!==0n||p.open!==1)throw Error('Unexpected new position')
    }
   }else{
    if(e.beforeProgram!==e.afterProgram||e.address!==t.owner&&e.beforeLamports!==e.afterLamports)throw Error('Unexpected SOL or program change')
    if(e.afterProgram===token){
     const change=r.tokenEffects.find(x=>x.address===e.address),want=routed.get(e.address)
     if(!change?.verified||change.delta!==String(want?.[0]??0n)||want&&(change.mintHex!==hex(want[1])||want[2]&&change.ownerHex!==hex(want[2])))throw Error('Unexpected routed token balance')
     if(want){routed.delete(e.address);if(e.address===input.source)debit=t.deposit}
    }else if(e.afterProgram!==manifest&&e.beforeData!==e.afterData)throw Error('Unexpected writable account mutation')
   }
  }
  const payer=r.effects.find(e=>e.address===t.owner)
  if(![order,bridge,position,dest].every(key=>r.effects.some(e=>e.address===key&&e.beforeLamports===null)))throw Error('Unsupported existing position or token accounts')
  if(routed.size||credit!==amount||debit!==t.deposit||!payer||payer.beforeProgram!==system||fee===null||fee>100000||(payer.beforeLamports??0)-(payer.afterLamports??0)!==rent+fee)throw Error('Unexplained routed expenditure')
  residual=credit-quantity*price/1000000n-BigInt(String(o.estimatedTotalFeeUsd))
  if(residual<0n)throw Error('Quote allocation exceeds custody credit')
 }catch(error){reasons.push(error instanceof Error?error.message:'Incomplete routed effects')}
 return {reasons,walletDebitMicro:debit?.toString()??null,verifiedEscrowCreditMicro:credit?.toString()??null,unallocatedCustodyMicro:residual?.toString()??null,rentLamports:rent}
}


