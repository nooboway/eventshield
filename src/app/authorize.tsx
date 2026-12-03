'use client'
import {useState} from 'react'
import {executionWallet} from './wallet'
import {authorizeIntent,type ApprovedIntent} from '../product/signing'
import {recoveryStore} from '../product/receipts'
export type ClientApproval=Omit<ApprovedIntent,'wire'> & {wire:string;review:string}
import {decodeSignature} from '../product/signature'
export function Authorize({approval}:{approval:ClientApproval}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
 async function run(){
   const wallet=executionWallet()
   if(!wallet||busy)return
   setBusy(true)
   try{
     const store=recoveryStore(localStorage)
     const execute=()=>authorizeIntent(wallet,{...approval,wire:Uint8Array.from(atob(approval.wire),c=>c.charCodeAt(0))},{
       authorized:async()=>{
         if(process.env.NEXT_PUBLIC_LIVE_EXECUTION_ENABLED!=='true'||wallet!==executionWallet())return false
         const r=await fetch('/api/execution',{cache:'no-store',headers:{authorization:'Bearer '+approval.review}})
         return r.ok&&(await r.json()).authorizationAvailable===true
       },
       persist:store.persist,
       submit:async(_,bytes)=>{
         const r=await fetch('/api/execution',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({review:approval.review,wire:btoa(String.fromCharCode(...bytes))})})
         if(!r.ok)throw Error('Submission outcome requires reconciliation')
         return decodeSignature((await r.json()).signature)
       }
     })
     if(navigator.locks)await navigator.locks.request('eventshield:'+approval.owner+':'+(approval.leg??approval.messageId),execute)
     else await execute()
     setMessage('Signature recorded. Check chain and keeper status in Activity.')
   }catch(e){setMessage(e instanceof Error?e.message:'Authorization unavailable')}
   finally{setBusy(false)}
 }
 return <div><button disabled={busy} onClick={run}>Authorize reviewed transaction</button><p role="status">{message}</p></div>
}



