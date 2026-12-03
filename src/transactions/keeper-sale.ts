import {Connection,VersionedTransaction} from '@solana/web3.js'
import type {Build} from '../venues/jupiter'
import {associated,ata,compute,inspectIdentity,mint,positionFields,prediction,system,token,type Review} from './order-identity'
import {inspectSignatures} from './signatures'
import {managedContext} from './jupiter-execution'
import {keepVerifiedApproval,messageDigest} from './submission'
import {PublicKey} from '@solana/web3.js'

export async function keeperSale(c:Connection,r:Review,build:Build,owner:string,position:string,h:Record<string,unknown>){
 try{
  const tx=VersionedTransaction.deserialize(Buffer.from(build.transaction!,'base64')),meta=build.txMeta as Record<string,unknown>
  const lastValidHeight=Number(meta?.lastValidBlockHeight)
  const o=build.order as Record<string,unknown>,order=String(o?.orderPubkey)
  const p=r.effects.find(e=>e.address===position)
  if(!p?.beforeData||!p.afterData||p.beforeProgram!==prediction||p.afterProgram!==prediction)throw Error('Owned position state unavailable')
  if(!process.env.JUPITER_VERIFIED_PREDICTION_PROGRAMS?.split(',').map(s=>s.trim()).includes(prediction))throw Error('Prediction program disabled by configuration')
  const before=positionFields(p.beforeData),after=positionFields(p.afterData)
  const price=BigInt(String(o.minSellPriceUsd)),floor=BigInt(String(h.sellPriceUsd))
  if(before.owner!==owner||before.claimed||before.open||before.contracts<=0n||before.contracts.toString()!==String(h.contractsMicro)||before.side!==Number(h.isYes)||typeof h.isYes!=='boolean'||price<floor||floor<=0n||price>1000000n)throw Error('Sale quantity, side or minimum price mismatch')
  if(after.owner!==owner||after.market!==before.market||after.side!==before.side||after.claimed||after.cost!==before.cost||after.contracts!==before.contracts||after.open!==1)throw Error('Unexpected pending position state')
  if(o.positionPubkey!==position||o.userPubkey!==owner||o.marketId!==h.marketId||o.isBuy!==false||o.isYes!==h.isYes||o.marketIdHash!==before.market||o.contractsMicro!==before.contracts.toString())throw Error('Sale order metadata mismatch')
  const ix=inspectIdentity(r,o,{owner,position,marketKey:before.market,yes:h.isYes,buy:false,quantity:before.contracts.toString(),price:price.toString(),deposit:'0'})
  const custody=ata(order)
  if(ix.accounts[9]!==custody||r.instructions.some(i=>i!==ix&&i.program!==compute)||!r.innerInstructions||r.simulationError||r.preSlot!==r.simulationSlot||r.feePayer!==owner||r.requiredSigners.length!==2||inspectSignatures(tx).some(s=>s.key!==owner&&s.status!=='valid'))throw Error('Sale simulation or managed signer unverified')
  if(meta.blockhash!==tx.message.recentBlockhash||!Number.isSafeInteger(lastValidHeight)||await c.getBlockHeight('confirmed')>lastValidHeight||!build.execution?.context)throw Error('Sale validity or execution context unavailable')
  const fee=(await c.getFeeForMessage(tx.message,'confirmed')).value
  if(fee===null||fee>100000)throw Error('Sale network fee exceeds review limit')
  let rent=0
  for(const e of r.effects){
   if(!e.postStateReturned||e.afterLamports===null)throw Error('Missing account after sale preparation')
   if(![owner,order,custody,position,ata(owner)].includes(e.address))throw Error('Unexpected writable sale account')
   if(e.beforeLamports===null){
    if(e.address!==order&&e.address!==custody)throw Error('Unexpected new sale account')
    const data=Buffer.from(e.afterData??'','base64')
    if(e.address===custody&&(e.afterProgram!==token||data.length!==165||!data.subarray(0,32).equals(new PublicKey(mint).toBuffer())||!data.subarray(32,64).equals(new PublicKey(order).toBuffer())||data.readBigUInt64LE(64)!==0n||data[108]!==1||data.subarray(72,108).some(Boolean)||data.subarray(109).some(Boolean)))throw Error('Unexpected sale custody state')
    if(data.length>1024||e.afterLamports!==await c.getMinimumBalanceForRentExemption(data.length))throw Error('Unexpected sale account rent')
    rent+=e.afterLamports
   }else if(e.beforeProgram!==e.afterProgram||(e.address!==owner&&e.beforeLamports!==e.afterLamports)||(e.address!==position&&e.beforeData!==e.afterData))throw Error('Unexpected sale account change')
  }
  const payer=r.effects.find(e=>e.address===owner)
  if(!r.effects.some(e=>e.address===custody&&e.beforeLamports===null))throw Error('Missing new sale custody')
  if(!payer||payer.beforeProgram!==system||(payer.beforeLamports??0)-(payer.afterLamports??0)!==fee+rent)throw Error('Unexpected sale wallet expenditure')
  const creations=new Set<string>()
  for(const group of r.innerInstructions)for(const call of group.instructions){
   if(r.instructions[group.index]!==ix||!('parsed' in call))throw Error('Unrecognized sale CPI')
   if(call.programId.toBase58()===system){
    const info=call.parsed.info
    const effect=r.effects.find(e=>e.address===info.newAccount)
    if(![order,custody].includes(info.newAccount)||info.source!==owner||!effect||info.lamports!==effect.afterLamports||info.owner!==effect.afterProgram||creations.has(info.newAccount))throw Error('Unrelated account creation')
    creations.add(info.newAccount)
   }
   const allowed:Record<string,string[]>={[associated]:['create','createIdempotent'],[system]:['createAccount'],[token]:['getAccountDataSize','initializeImmutableOwner','initializeAccount3']}
   if(!allowed[call.programId.toBase58()]?.includes(call.parsed.type))throw Error('Unexpected sale transfer or CPI')
  }
  if(creations.size!==2)throw Error('Missing sale account creation evidence')
  const expires=Date.now()+10000,digest=messageDigest(tx),effects={position,market:h.marketId,isYes:h.isYes,contractsMicro:before.contracts.toString(),minPriceMicro:price.toString(),rent,fee,realizedProceedsMicro:null}
  const ticket=keepVerifiedApproval({owner,digest,expires,lastValidHeight,venue:'jupiter',intent:'sell',network:'solana:mainnet',source:'jupiter',order,effects,context:managedContext(build.execution)},[])
  return {approval:ticket?{owner,market:String(h.marketId),order,wire:build.transaction,validUntil:expires,submission:'venue',messageId:digest,review:ticket,leg:'sell/'+position,association:{workflow:'sale',position,isYes:h.isYes,blockhash:meta.blockhash,lastValidHeight,subaccount:null,expectedLots:null}}:null,reasons:[],effects,proceedsMicro:null}
 }catch(error){return {approval:null,reasons:[error instanceof Error?error.message:'Sale inspection unavailable'],proceedsMicro:null}}
}


