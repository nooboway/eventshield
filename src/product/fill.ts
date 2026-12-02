type Row=Record<string,unknown>
export interface Identity{order:string;position:string;owner:string;market:string;isYes:boolean}
export function verifiedFill(id:Identity,status:unknown,history:{data:Row[];pagination?:{hasNext?:boolean}},held:Row|undefined){
 if(status!=='filled'||history.pagination?.hasNext!==false||!held||held.ownerPubkey!==id.owner||held.marketId!==id.market||
   (held.pubkey??held.positionPubkey)!==id.position||held.isYes!==id.isYes||String(held.openOrders)!=='0')return null
 const events=history.data.filter(r=>r.orderPubkey===id.order&&r.eventType==='order_filled')
 // Multi-event records may carry cumulative fields. Avoid summing them twice.
 if(events.length!==1)return null
 const r=events[0]
 if(r.ownerPubkey!==id.owner||r.marketId!==id.market||r.positionPubkey!==id.position||r.isYes!==id.isYes||r.isBuy!==true)return null
 const amount=(v:unknown)=>typeof v==='string'&&/^\d+$/.test(v)?BigInt(v):null
 const qty=amount(r.filledContractsMicro),cost=amount(r.totalCostUsd),fees=amount(r.feeUsd),current=amount(held.contractsMicro)
 if(!qty||!cost||fees===null||current===null||current<qty)return null
 return {contractsMicro:qty.toString(),costMicro:cost.toString(),feesMicro:fees.toString(),source:'order history and current position'}
}
