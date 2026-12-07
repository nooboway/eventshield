export interface Row{name:string;perp:string;combined:string|null}
export const usd=(s:string|number|null|undefined)=>s==null?'Unavailable':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(s)/1e6)
export function Chart({rows}:{rows:Row[]}){
 const bound=Math.max(1,...rows.flatMap(r=>[Math.abs(Number(r.perp)),Math.abs(Number(r.combined))]))
 const scale=(n:number)=>n/bound*90
 return (
  <figure className="scenario-chart">
   <div className="legend"><span>● Unprotected</span><span>● With hedge</span></div>
   <svg className="chart-svg" viewBox={'0 0 580 '+(rows.length*30+24)} role="img" aria-label="Scenario PnL in USD, losses left of zero, gains right of zero">
    <line x1="330" x2="330" y1="0" y2={rows.length*30} stroke="var(--chart-axis)"/>
    {rows.map((r,i)=><g key={r.name} transform={'translate(0 '+i*30+')'}><text x="0" y="15">{r.name}</text>{[r.perp,r.combined].map((v,k)=>v===null?null:<rect key={k} x={330+Math.min(0,scale(Number(v)))} y={5+k*8} width={Math.max(1,Math.abs(scale(Number(v))))} height="6" rx="2" fill={k?'var(--chart-hedged)':'var(--chart-unprotected)'}/>)}<text x="570" textAnchor="end" y="16">{usd(r.combined)}</text></g>)}
    <text x="330" textAnchor="middle" y={rows.length*30+16}>$0</text>
   </svg>
   <div className="chart-cards" aria-label="Scenario outcomes">
    {rows.map(r=>(
     <div key={r.name} className="chart-card">
      <strong>{r.name}</strong>
      <div className="chart-card-row"><span>Unprotected</span><b>{usd(r.perp)}</b></div>
      <div className="chart-card-row"><span>With hedge</span><b className="chart-hedged">{usd(r.combined)}</b></div>
     </div>
    ))}
   </div>
  </figure>
 )
}
