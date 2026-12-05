'use client'
import {Authorize,type ClientApproval} from './authorize'
import {useCallback,useEffect,useState} from 'react'
import {recoveryStore,type RecoveryRecord} from '../product/receipts'
import {RECEIPTS_UPDATED_EVENT} from './wallet-execution'
function OrderEvidence({record}:{record:RecoveryRecord}){
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false)
 const [approval,setApproval]=useState<ClientApproval|null>(null)
 const [reserve,setReserve]=useState(''),[terminal,setTerminal]=useState(false)
 async function inspectPerp(){
   setBusy(true)
   try{
     const a=record.association
     const res=await fetch('/api/prepare-perp',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
       ...a?.strategy,owner:record.owner,position:a?.position,order:record.order,market:record.market,workflow:a?.workflow,reserve
     })})
     const data=await res.json();setApproval(data.inspection?.approval??null);setStatus(JSON.stringify({stage:data.stage,quantity:data.quantity,margin:data.marginAssumption,error:data.error,reasons:data.inspection?.reasons},null,2))
   }catch{setStatus('Second-leg inspection unavailable')}
   finally{setBusy(false)}
 }
 const refresh=useCallback(async()=>{
   setBusy(true)
   try{
     const query=new URLSearchParams({order:record.order})
     if(record.leg==='phoenix-onboarding'){query.set('kind','phoenix-onboarding');query.set('owner',record.owner)}
     if(record.association?.workflow==='sale')query.set('kind','jupiter-sale')
     if(record.association){
       query.set('owner',record.owner);query.set('position',record.association.position);query.set('market',record.market)
       query.set('side',record.association.isYes?'YES':'NO')
       if(record.association.subaccount!==null)query.set('subaccount',String(record.association.subaccount))
     }
     if(record.signatureHex)query.set('signature',record.signatureHex)
     const res=await fetch('/api/reconcile?'+query,{cache:'no-store'})
     const body=await res.json()
     setTerminal(res.ok&&!!body.association?.fill&&['confirmed','finalized'].includes(body.confirmation))
     setStatus(res.ok?JSON.stringify(body,null,2):body.error)
   }catch{setStatus('Unable to reconcile. Submission outcome remains unknown.')}
   finally{setBusy(false)}
 },[record])
 useEffect(()=>{void refresh()},[refresh])
 return <details><summary>{record.market} · {record.state}</summary><p>Order {record.order}</p>
 <button className="secondary" disabled={busy} onClick={refresh}>Check chain and keeper</button><pre role="status">{status}</pre>{terminal&&record.association?.strategy&&<><label>Recovery reserve (USD)<input value={reserve} onChange={e=>setReserve(e.target.value)}/></label><button disabled={busy||!reserve} onClick={inspectPerp}>Inspect resized Phoenix leg</button></>}{approval&&<Authorize approval={approval}/>}</details>
}
export function WalletReceipts({owner}:{owner:string}){
 const [snapshot,set]=useState<{owner:string;records:RecoveryRecord[];error?:string}>()
 useEffect(()=>{
   const read=()=>{try{set({owner,records:recoveryStore(localStorage).list(owner)})}
     catch{set({owner,records:[],error:'Local recovery records unavailable'})}}
   read()
   window.addEventListener('storage',read)
   window.addEventListener(RECEIPTS_UPDATED_EVENT,read)
   return ()=>{window.removeEventListener('storage',read);window.removeEventListener(RECEIPTS_UPDATED_EVENT,read)}
 },[owner])
 if(snapshot?.owner!==owner)return null
 return <section><h2>Execution receipts</h2><p>{snapshot.error??(!snapshot.records.length?'No execution receipts saved for this wallet.':'Local records require venue confirmation.')}</p>
 {snapshot.records.map(r=><OrderEvidence key={r.owner+r.messageId} record={r}/>)}</section>
}
