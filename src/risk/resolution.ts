import {decimal,type Market,type Exposure} from './engine'

export type Side = 'YES'|'NO'
export interface Rule {kind:'touch'|'terminal'; asset:string; threshold:bigint; down:boolean; inclusive:boolean}
export function parseRule(m:Market):Rule|null {
  if(m.rulesSecondary?.trim())return null
  const text=m.rulesPrimary.trim()
  // Deliberately closed grammar. New settlement clauses require review.
  const terminal=text.match(/^This market resolves to YES if the Binance ([A-Z0-9]+)\/USDT closing price at the end of the observation window is (below|above|at or below|at or above) \$([0-9]+(?:\.[0-9]+)?); otherwise it resolves to NO\.$/)
  if(terminal)return {kind:'terminal',asset:terminal[1],threshold:decimal(terminal[3]),down:terminal[2].endsWith('below'),inclusive:terminal[2].startsWith('at')}
  const title=m.title.match(/^([↓↑])\s*\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/)
  const [condition,...notes]=text.split(/\r?\n\s*\r?\n/)
  const match=condition.match(/^This market will immediately resolve to "Yes" if any Binance 1 minute candle for [\w ]+ \(([A-Z0-9]+)\/USDT\) (?:between (?:[A-Za-z]+ \d{1,2}, \d{4}, \d\d:\d\d|the creation of this market) and [A-Za-z]+ \d{1,2}, \d{4}, \d\d:\d\d in the ET timezone|during the date range specified in the title \(from 12:00 AM ET on the first date to 11:59 PM ET on the last\)) has a final "(Low|High)" price equal to or (lower|greater) than the price specified in the title\. Otherwise, this market will resolve to "No\."$/)
  if(!title||!match)return null
  const [,asset,field,comparison]=match
  const down=title[1]==='↓'
  if(down!==(field==='Low')||down!==(comparison==='lower'))return null
  const source='The resolution source for this market is Binance, specifically the '+asset+'/USDT "'+field+'" prices available at https://www.binance.com/en/trade/'+asset+'_USDT, with the chart settings on "1m"'
  const disclaimer='Please note that the outcome of this market depends solely on the price data from the Binance '+asset+'/USDT trading pair. Prices from other exchanges, different trading pairs, or spot markets will not be considered for the resolution of this market.'
  if(notes.length!==2||![source+' for one-minute candles selected on the top bar.',source+' candles selected on the top bar.'].includes(notes[0])||notes[1]!==disclaimer)return null
  return {kind:'touch',asset,down,inclusive:true,threshold:decimal(title[2].replaceAll(',','')+(title[3]?'.'+title[3]:''))}
}
export function protectiveSide(r:Rule,p:Exposure):Side|null {
  if(!p.lots||p.asset!==r.asset||r.threshold<=0n||p.reference<=0n)return null
  const adverseDown=p.lots>0n
  if(adverseDown?r.threshold>=p.reference:r.threshold<=p.reference)return null
  if(adverseDown===r.down)return 'YES'
  return r.kind==='terminal'?'NO':null
}
export interface Horizon { observationStart:number; observationEnd:number; acquired:number; protectStart:number; protectEnd:number; expiry:number; hedgeExit:number|null; cashAvailable:number|null; priorTouch:'yes'|'no'|'unknown' }
export function horizonIssues(r:Rule,h:Horizon){
  const issues:string[]=[]
  const times=[h.observationStart,h.observationEnd,h.acquired,h.protectStart,h.protectEnd,h.expiry,...[h.hedgeExit,h.cashAvailable].filter((x):x is number=>x!==null)]
  if(!times.every(x=>Number.isSafeInteger(x)&&x>=0)||h.observationEnd<=h.observationStart||h.expiry<h.observationEnd||h.protectEnd<=h.protectStart||h.acquired>h.protectStart||h.protectStart<h.observationStart||h.protectEnd>h.observationEnd)issues.push('Incompatible observation or protection period')
  if(r.kind==='touch'&&h.acquired>h.observationStart&&h.priorTouch!=='no')issues.push('Prior qualifying touch established or unknown')
  if(r.kind==='terminal'&&h.protectEnd!==h.observationEnd)issues.push('Terminal observation differs from planned perp exit')
  if(h.hedgeExit!==null&&h.hedgeExit<h.observationEnd)issues.push('Early hedge exit depends on resale proceeds')
  if(h.cashAvailable!==null&&(h.cashAvailable<h.acquired || (r.kind==='terminal'&&h.cashAvailable<h.observationEnd)))issues.push('Invalid settlement availability')
  return issues
}
// Inputs are oracle observations from the contractual window, not Phoenix marks.
export function outcome(r:Rule,side:Side,observation:{price:bigint|null;complete:boolean;priorTouch:Horizon['priorTouch']}){
  const {price,complete,priorTouch}=observation
  if(price!==null&&price<=0n)throw Error('Invalid oracle price')
  const hit=price===null?null:r.down?(r.inclusive?price<=r.threshold:price<r.threshold):(r.inclusive?price>=r.threshold:price>r.threshold)
  const yes=r.kind==='terminal'?(complete?hit:null):priorTouch==='yes'||hit===true?true:complete&&priorTouch==='no'?hit:null
  return yes===null?null:side==='YES'?yes:!yes
}
export type Evidence<T> =
 | {kind:'unavailable'|'unresolved';reason:string}
 | {kind:'historical'|'indicative'|'assumed';value:T;asOf:number}
 | {kind:'executable';value:T;quoteId:string;expiresAt:number}
 | {kind:'actual';value:T;signature:string}

