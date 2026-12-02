// USD, prices and contracts use millionths. Base quantities retain native lot precision.
export const M = 1_000_000n
const abs = (x: bigint) => x < 0n ? -x : x
const min = (x: bigint,y: bigint) => x < y ? x : y
const ceil = (x: bigint,y: bigint) => (x+y-1n)/y
export function decimal(s:string, places=6):bigint {
  if (!Number.isInteger(places)||Math.abs(places)>38||!/^[-]?\d+(\.\d+)?$/.test(s)) throw Error('Invalid fixed-point input')
  const [whole,fraction='']=s.replace('-','').split('.')
  const shift=places-fraction.length
  const digits=BigInt(whole+fraction)
  const scale=10n**BigInt(Math.abs(shift))
  if(shift<0 && digits%scale) throw Error('Quantity is off the native grid')
  return (s.startsWith('-')?-1n:1n)*(shift<0?digits/scale:digits*scale)
}
export function baseUnits(lots:bigint,e:number):string {
  if(!Number.isInteger(e)||Math.abs(e)>38)throw Error('Invalid lot exponent')
  if(e<=0)return String(lots*10n**BigInt(-e))
  const s=String(abs(lots)).padStart(e+1,'0')
  return (lots<0n?'-':'')+s.slice(0,-e)+'.'+s.slice(-e)
}
export interface Exposure {asset:string;lots:bigint; exponent:number;entry:bigint|null;reference:bigint; liquidation:bigint|null}
export function value(p:Exposure,price:bigint){
  baseUnits(p.lots,p.exponent)
  return p.exponent>=0?p.lots*price/(10n**BigInt(p.exponent)):p.lots*price*10n**BigInt(-p.exponent)
}
export function exposure(p:Exposure){
  if(p.reference<=0n || (p.entry!==null&&p.entry<=0n))throw Error('Invalid price')
  return {units:baseUnits(p.lots,p.exponent),notional:abs(value(p,p.reference)),unrealized:p.entry===null?null:value(p,p.reference-p.entry)}
}
export interface Market {marketId:string;title:string;status:string;result?:unknown;tradable?:boolean;openTime:string;closeTime:string;rulesPrimary:string;rulesSecondary?:string}
export interface Level {ask:bigint; size:bigint}
export function asks(oppositeBids:readonly string[][],unit:"cents"|"dollars"="cents"):Level[]{
  return oppositeBids.map(([cents,contracts])=>{
    const ask=M-decimal(cents,unit==="cents"?4:6),size=decimal(contracts)
    if(ask<=0n||ask>=M||size<0n)throw Error('Invalid binary book')
    return {ask,size}
  }).filter(l=>l.size>0n).sort((a,b)=>Number(a.ask-b.ask))
}
export function assess(m:Market,p:Exposure,levels:Level[],now:number,end:number,observed:number){
  const reasons:string[]=[]
  const open=Number(m.openTime),close=Number(m.closeTime)
  if(m.status!=='open'||m.result!==null||m.tradable===false||!open||!close||!(open<=now&&now<close))reasons.push('Unavailable child market')
  if(!levels.length||levels[0].ask<=0n)reasons.push('No positive ask')
  if(!(observed<=now&&now-observed<=30))reasons.push('Stale or unknown book')
  if(!(end>now&&end<=close))reasons.push('Protection horizon exceeds window')
  const rule=m.rulesPrimary??''
  const pair=rule.match(/any Binance 1 minute candle for [^(]+\(([A-Z0-9]+)\/USDT\)/)
  const title=m.title.match(/^([↓↑])\s*\$?([\d,]+(?:\.\d+)?)$/)
  const down=title?.[1]==='↓'
  const direction=down?/final "Low" price equal to or lower than/:/final "High" price equal to or higher than/
  const direct=!!pair&&pair[1]===p.asset
  const relation=direct?'direct':/Federal Open Market Committee/.test(rule)?'indirect':'unsupported'
  if(!direct || !title || !direction.test(rule)||m.rulesSecondary?.trim())reasons.push(relation==='indirect'?'Explicit conditional asset-price assumption required':'Unverified resolution mapping')
  if(!p.lots||(p.lots>0n)!==down)reasons.push('YES does not protect this direction')
  const threshold=title?decimal(title[2].replaceAll(',','')):null
  if(threshold!==null && (down?threshold>=p.reference:threshold<=p.reference))reasons.push('Threshold outside adverse direction')
  return {eligible:!reasons.length,reasons,relation,threshold,side:'YES' as const,rules:rule,
    basis:{asset:direct?'same underlying':'unverified',reference:'Binance spot and Phoenix reference can diverge',temporal:{open,close,end},resolution:direction.test(rule)?'one-minute candle touch':'unverified',settlement:'Claimable proceeds may arrive after perp loss'},
    liquidation:p.liquidation===null?'indeterminate':threshold!==null&&(down?p.liquidation>=threshold:p.liquidation<=threshold)?'liquidation can precede threshold':'venue reference supplied'}
}
export interface Sizing {budget:bigint; targetBps:bigint; loss:bigint; minOrder:bigint; maxOrder:bigint|null; feeBps:bigint}
export interface Fill {contracts:bigint;cost:bigint;fees:bigint}
export function size(levels:Level[],s:Sizing){
  if(s.targetBps<=0n||s.targetBps>10000n||s.budget<0n||s.loss<=0n||s.minOrder<0n||s.feeBps<0n||(s.maxOrder!==null&&s.maxOrder<s.minOrder))throw Error('Invalid sizing assumptions')
  const target=ceil(s.loss*s.targetBps,10000n)
  const fee=(cost:bigint)=>ceil(cost*s.feeBps,10000n)
  let cost=0n,contracts=0n,last=0n
  for(const {ask,size:depth} of levels){
    if(ask<=0n||ask>=M||ask<last||depth<0n)throw Error('Invalid ask ladder')
    const spend=(steps:bigint)=>cost+ceil(steps*10000n*ask,M)
    let lo=0n,hi=depth/10000n
    while(lo<hi){const mid=(lo+hi+1n)/2n,c=spend(mid);if(c+fee(c)<=s.budget&&c<=(s.maxOrder??s.budget))lo=mid;else hi=mid-1n}
    if(!lo)continue
    const net=(n:bigint)=>contracts+n*10000n-spend(n)-fee(spend(n))
    if(net(lo)<=contracts-cost-fee(cost))break
    if(net(lo)>=target && spend(lo)>=s.minOrder){hi=lo;lo=0n;while(lo<hi){const mid=(lo+hi)/2n;if(net(mid)>=target && spend(mid)>=s.minOrder)hi=mid;else lo=mid+1n}}
    cost=spend(lo);contracts+=lo*10000n;last=ask
    if(contracts-cost-fee(cost)>=target && cost>=s.minOrder)break
  }
  if(cost<s.minOrder){cost=0n;contracts=0n;last=0n}
  return {contracts,cost,fees:fee(cost),estimatedCoverageBps:(contracts-cost-fee(cost))*10000n/s.loss,targetBps:s.targetBps,highPremium:last>M/2n,impactMicroUsd:last&&last-levels[0].ask,quotedCoverage:null,actualCoverage:null}
}
export function scenario(p:Exposure,exit:bigint,fill:Fill,won:boolean|null,assumption:string){
  if(exit<=0n||fill.contracts<0n||fill.cost<0n||fill.fees<0n)throw Error('Invalid scenario')
  const perp=value(p,exit-p.reference),outlay=fill.cost+fill.fees,payout=won===null?null:won?fill.contracts:0n
  const hedge=payout===null?null:payout-outlay,combined=hedge===null?null:perp+hedge
  return {reference:p.reference,exit,assumption,won,perp,outlay,payout,hedge,combined,residual:combined===null?null:combined<0n?-combined:0n,coverageBps:perp<0n&&hedge!==null?hedge*10000n/-perp:null,markValue:null,exitProceeds:null,phoenixCollateralCredit:0n}
}
export function touch(down:boolean,threshold:bigint,oracleExtreme:bigint|null,windowComplete:boolean){
  if(oracleExtreme===null)return null
  return (down?oracleExtreme<=threshold:oracleExtreme>=threshold)?true:windowComplete?false:null
}


