import {useState} from 'react'
import {advance,type Stage} from '../product/workflow'
export function Recovery(){
 const [stage,S]=useState<Stage>('review')
 const path=['prepare','authorize','submit','confirm','partial fill','terminal fill','prepare resized perp','decline'] as const
 const stages:Stage[]=['review','prepared','authorized','submitted','confirmed','partial','hedge reconciled','perp prepared','standalone hedge']
 const i=stages.indexOf(stage)
 return <details><summary>Explore recovery · synthetic rehearsal</summary><p>Open Protected Position · {stage}</p>
 {stage==='partial'&&<p>Keeper order still open. Wait for terminal order state before resizing.</p>}
 {stage==='standalone hedge'&&<p>Second leg declined. The event position remains open. A sale requires a fresh exit quote and separate authorization.</p>}
 <button className="secondary" onClick={()=>i<path.length?S(advance(stage,path[i],'open')):S('review')}>{i<path.length?'Simulate '+path[i]:'Restart rehearsal'}</button></details>
}
