import {exposure,decimal,type Exposure} from './engine'
import {phoenix} from '../venues/phoenix'
type Snapshot=Awaited<ReturnType<ReturnType<typeof phoenix>['trader']>>
export function portfolio(state:Snapshot,markets:ReadonlyMap<string,{exponent:number;reference:bigint}>) {
  return state.snapshot.subaccounts.map(s=>({
    authority:state.authority,slot:state.slot,index:s.subaccountIndex,collateral:s.collateral,
    marginMode:(s.subaccountIndex===0?'cross':'isolated') as 'cross'|'isolated',
    positionCount:(s.positions??[]).length,
    openOrderCount:Array.isArray(s.orders)?s.orders.length:0,
    spotCollateralCount:Array.isArray(s.spotCollaterals)?s.spotCollaterals.length:0,
    riskState:s.margin?.riskState??null,
    riskTier:s.margin?.riskTier??null,
    equity:s.margin?.portfolioValue??null,maintenance:s.margin?.maintenanceMargin??null,
    withdrawable:s.margin?.withdrawableQuoteCollateral??null,margin:s.margin??null,
    positionsAvailable:Array.isArray(s.positions),positions:(s.positions??[]).map(row=>{
      const m=markets.get(row.symbol)
      if(!m)return {source:row,normalized:null}
      let entry:bigint|null=null
      if(row.entryPriceUsd){try{entry=decimal(row.entryPriceUsd)}catch{/* Exact source remains available when finer than micro-USD. */}}
      const p:Exposure={asset:row.symbol,lots:BigInt(row.basePositionLots),exponent:m.exponent,reference:m.reference,
        entry,liquidation:null}
      return {source:row,normalized:{...p,...exposure(p)}}
    })
  }))
}
export interface Alternative { suitable?:boolean; horizon?:import("./resolution").Horizon; id:string; basisGroup:string; costWithFees:bigint; residuals:readonly bigint[] }
// Compare only identical scenario vectors, settlement assumptions and protection windows.
export function frontier<T extends Alternative>(options:readonly T[]){
  const candidates=options.filter(x=>x.suitable!==false)
  return candidates.filter(a=>!candidates.some(b=>b!==a&&a.basisGroup===b.basisGroup&&JSON.stringify(a.horizon)===JSON.stringify(b.horizon)&&
    a.residuals.length===b.residuals.length&&b.costWithFees<=a.costWithFees&&
    b.residuals.every((r,i)=>r<=a.residuals[i])&&
    (b.costWithFees<a.costWithFees||b.residuals.some((r,i)=>r<a.residuals[i]))))
}



