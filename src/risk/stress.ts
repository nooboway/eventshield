import {scenario, type Exposure,type Fill} from './engine'
export interface StressCase {
  exitPrice:bigint; lifecycle:'open'|'closed'|'liquidated';eventWon:boolean|null
  settlement:'pending'|'settled';assumption:string;conditionalImpact?:string
}
export function stress(p:Exposure,fill:Fill,s:StressCase,relation:'direct'|'indirect',withdrawable:bigint|null,fromPhoenix:bigint){
  if(!s.assumption.trim()||(relation==='indirect'&&!s.conditionalImpact?.trim()))throw Error('Explicit path and conditional price assumptions required')
  if(fromPhoenix<0n||fromPhoenix>fill.cost+fill.fees)throw Error('Invalid collateral source')
  const result=scenario(p,s.exitPrice,fill,s.eventWon,s.assumption)
  return {...result,lifecycle:s.lifecycle,settlement:s.settlement,conditionalImpact:s.conditionalImpact,
    cashReceived:s.settlement==='pending'?0n:result.payout,
    warnings:[...(s.lifecycle==='liquidated'?['Perp already liquidated; payout cannot reverse liquidation']:[]),
      ...(s.lifecycle==='closed'?['Use actual close price; later moves do not change realized perp PnL']:[]),
      ...(s.settlement==='pending'?['Settlement cash unavailable']:[]),
      ...(p.liquidation===null?['Cross-margin liquidation boundary indeterminate']:[]),
      ...(fromPhoenix>0n&&(withdrawable===null||withdrawable<fromPhoenix)?['Insufficient or unknown withdrawable collateral']:[]),
      ...(result.residual!==null&&result.residual>0n?['Residual loss remains']:[])],
    excludedCosts:['funding','perp trading fees','liquidation penalty','network fees','early exit costs']}
}
export function reconcileCoverage(fill:Fill,loss:bigint,signature:string){
  if(!signature.trim()||fill.contracts<0n||fill.cost<0n||fill.fees<0n)throw Error('Confirmed fill evidence required')
  return {signature,actualConditionalCoverageBps:loss>0n?(fill.contracts-fill.cost-fill.fees)*10000n/loss:null}
}
