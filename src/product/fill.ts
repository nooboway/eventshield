type Row=Record<string,unknown>
export interface Identity{order:string;position:string;owner:string;market:string;isYes:boolean}
export function verifiedFill(id:Identity,status:unknown,history:{data:Row[];pagination?:{hasNext?:boolean}},held:Row|undefined){
 if(status!=='filled'||history.pagination?.hasNext!==false||!held||held.ownerPubkey!==id.owner||held.marketId!==id.market||
   (held.pubkey??held.positionPubkey)!==id.position||held.isYes!==id.isYes||String(held.openOrders)!=='0')return null
 const events=history.data.filter(r=>r.orderPubkey===id.order&&r.eventType==='order_filled')
 if(!events.length)return null
 const amount=(v:unknown)=>typeof v==='string'&&/^\d+$/.test(v)?BigInt(v):null
 const ids=new Set<string>()
 let qty=0n,cost=0n,fees=0n
 for(const r of events){
   if(r.ownerPubkey!==id.owner||r.marketId!==id.market||r.positionPubkey!==id.position||r.isYes!==id.isYes||r.isBuy!==true)return null
   if(events.length>1){
     if(r.id==null||ids.has(String(r.id)))return null
     ids.add(String(r.id))
   }
   const q=amount(r.filledContractsMicro),c=amount(r.totalCostUsd),f=amount(r.feeUsd)
   if(!q||!c||f===null)return null
   qty+=q;cost+=c;fees+=f
 }
 const current=amount(held.contractsMicro)
 if(current===null||current<qty)return null
 // Accept multiple rows only when independent holdings and cost basis corroborate their totals.
 if(events.length>1&&(current!==qty||amount(held.totalCostUsd)!==cost))return null
 return {contractsMicro:qty.toString(),costMicro:cost.toString(),feesMicro:fees.toString(),source:'order history and current position'}
}
