import {verifiedFill} from '../../../product/fill'
import {phoenix} from '../../../venues/phoenix'
import {PublicKey} from '@solana/web3.js'
import {request} from '../../../venues/jupiter'
import {readRpc} from '../../../rpc/read'

// Solana signature is the base58 encoding of all 64 signature bytes.
function signatureBase58(hex:string){
  if(!/^[0-9a-f]{128}$/.test(hex)||/^0+$/.test(hex))throw Error('Invalid transaction identifier')
  const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let n=BigInt('0x'+hex), encoded=''
  while(n){encoded=alphabet[Number(n%58n)]+encoded;n/=58n}
  return '1'.repeat((hex.match(/^(00)*/)?.[0].length??0)/2)+encoded
}
export async function GET(req:Request){
 const country=req.headers.get('x-vercel-ip-country')
 if(process.env.VERCEL&&(!country||['US','KR'].includes(country)))return Response.json({error:'Regional restriction'},{status:403})
 const query=new URL(req.url).searchParams
 try{
   const order=new PublicKey(query.get('order')??'').toBase58()
   const sig=query.get('signature')
   const [chain,venue]=await Promise.allSettled([
     sig?readRpc(async c=>(await c.getSignatureStatuses([signatureBase58(sig)],{searchTransactionHistory:true})).value[0]):null,
     request('/orders/status/'+order)
   ])
   let association:unknown=null
   if(query.has('owner')&&query.has('position')){
     const owner=new PublicKey(query.get('owner')!).toBase58()
     const position=new PublicKey(query.get('position')!).toBase58()
     const market=query.get('market')??''
     const [holdings,trader,history]=await Promise.all([
       request<{data:Record<string,unknown>[]}>('/positions?'+new URLSearchParams({ownerPubkey:owner,marketId:market})),
       phoenix().trader(owner),request<{data:Record<string,unknown>[];pagination:{hasNext:boolean}}>(`/history?ownerPubkey=${owner}`)
     ])
     const event=holdings.data.find(p=>(p.pubkey??p.positionPubkey)===position&&p.ownerPubkey===owner&&p.marketId===market&&p.isYes===(query.get('side')==='YES'))
     const sub=query.get('subaccount')
     const perp=sub!==null&&/^\d+$/.test(sub)?trader.snapshot.subaccounts.find(s=>s.subaccountIndex===Number(sub))?.positions?.find(p=>p.symbol==='BTC'):null
     const status=venue.status==='fulfilled'?(venue.value as {status?:string}|null)?.status:null
     const fill=verifiedFill({order,position,owner,market,isYes:query.get('side')==='YES'},status,history,event)
     association={fill,currentEvent:event??null,currentPerp:perp??null,phoenixSlot:trader.slot,
       relation:!event?'event holding unavailable':!perp?'no matched perpetuals exposure':'both holdings observed; order-specific attribution requires reconciliation'}
   }
   const evidence=chain.status==='fulfilled'?chain.value:null
   const confirmation=!evidence?'unknown':evidence.err?'failed':evidence.confirmationStatus??'unknown'
   return Response.json({order,confirmation,association,venue:venue.status==='fulfilled'?venue.value:null,asOf:Date.now()},{headers:{'cache-control':'no-store'}})
 }catch{return Response.json({error:'Invalid recovery identifiers'},{status:400})}
}


