export function reconcileKeeperSale(id:{owner:string;order:string;position:string;market:string;isYes:boolean},status:unknown,
 history:{data:Record<string,unknown>[];pagination?:{hasNext?:boolean}},holding:Record<string,unknown>|undefined){
 const remaining=holding&&holding.ownerPubkey===id.owner&&(holding.pubkey??holding.positionPubkey)===id.position&&
   holding.marketId===id.market&&holding.isYes===id.isYes&&/^\d+$/.test(String(holding.contractsMicro))
   ?String(holding.contractsMicro):null
 const phase=status==='created'?'pending':status==='partiallyfilled'?'partial':status==='failed'?'failed':status==='filled'?'terminal':'unknown'
 let proceeds:string|null=null
 if(phase==='terminal'&&history.pagination?.hasNext===false){
   const rows=history.data.filter(r=>r.orderPubkey===id.order&&r.eventType==='order_filled')
   // Until the provider distinguishes fill deltas from cumulative totals, use
   // a single unambiguous order-specific proceeds record.
   if(rows.length===1){
     const r=rows[0]
     if(r.ownerPubkey===id.owner&&r.positionPubkey===id.position&&r.marketId===id.market&&r.isYes===id.isYes&&
       r.isBuy===false&&/^\d+$/.test(String(r.netProceedsUsd)))proceeds=String(r.netProceedsUsd)
   }
 }
 return {phase,realizedProceedsMicro:proceeds,remainingContractsMicro:remaining,complete:phase==='terminal'&&proceeds!==null&&remaining==='0'}
}
