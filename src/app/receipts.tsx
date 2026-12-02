'use client'
import {useEffect,useState} from 'react'
import {recoveryStore,type RecoveryRecord} from '../product/receipts'
function OrderEvidence({record}:{record:RecoveryRecord}){
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false)
 async function refresh(){
   setBusy(true)
   try{
     const query=new URLSearchParams({order:record.order})
     if(record.signatureHex)query.set('signature',record.signatureHex)
     const res=await fetch('/api/reconcile?'+query,{cache:'no-store'})
     const body=await res.json()
     setStatus(res.ok?JSON.stringify({confirmation:body.confirmation,venue:body.venue??'unavailable'},null,2):body.error)
   }catch{setStatus('Unable to reconcile. Submission outcome remains unknown.')}
   finally{setBusy(false)}
 }
 return <details><summary>{record.market} · {record.state}</summary><p>Order {record.order}</p>
 <button className="secondary" disabled={busy} onClick={refresh}>Check chain and keeper</button><pre role="status">{status}</pre></details>
}
export function WalletReceipts({owner}:{owner:string}){
 const [snapshot,set]=useState<{owner:string;records:RecoveryRecord[];error?:string}>()
 useEffect(()=>{
   const read=()=>{try{set({owner,records:recoveryStore(localStorage).list(owner)})}
     catch{set({owner,records:[],error:'Local recovery records unavailable'})}}
   read()
   window.addEventListener('storage',read)
   return ()=>window.removeEventListener('storage',read)
 },[owner])
 if(snapshot?.owner!==owner)return null
 return <section><h2>Execution receipts</h2><p>{snapshot.error??(!snapshot.records.length?'No execution receipts saved for this wallet.':'Local records require venue confirmation.')}</p>
 {snapshot.records.map(r=><OrderEvidence key={r.owner+r.messageId} record={r}/>)}</section>
}

