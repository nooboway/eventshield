import {assess,size,type Exposure,type Market,type Level,type Sizing} from './engine'
import type {Evidence,Horizon,Side} from './resolution'

// Public assessment for a UI consuming discovery data. Quote and fill adapters
// must supply independent evidence before presenting either as available.
export function protectionEstimate(input:{
  market:Market; position:Exposure; horizon:Horizon; side:Side; now:number
  book:{kind:'historical'|'indicative';asOf:number;levels:Level[]}; limits:Sizing
}){
  const {market,position,horizon,side,now,book,limits}=input
  const quality=assess(market,position,book.levels,now,horizon.protectEnd,book.asOf,horizon,side)
  const plan=quality.eligible?size(book.levels,limits):null
  const unavailable=(reason:string):Evidence<never>=>({kind:'unavailable',reason})
  return {quality, horizon,bookKind:book.kind,fee:{kind:'assumed' as const,value:limits.feeBps,asOf:now},
    indicative:plan?{kind:book.kind,value:plan,asOf:book.asOf}:unavailable(quality.reasons.join('; ')),
    executable:unavailable('No executable venue quote'),actual:unavailable('No confirmed fill'),
    suitable:book.kind==='indicative'&&(quality.eligibility==='reported tradable'||(market.tradable===undefined&&market.marketId.startsWith('POLY-')))&&quality.eligible&&plan?.suitable===true,
    settlement:horizon.cashAvailable===null?unavailable('Settlement availability unknown'):{kind:'assumed' as const,value:horizon.cashAvailable,asOf:now}}
}

