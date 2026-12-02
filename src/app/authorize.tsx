'use client'
import {useState} from 'react'
import {executionWallet} from './wallet'
import {authorizeIntent,type ApprovedIntent} from '../product/signing'
import {recoveryStore} from '../product/receipts'
export type ClientApproval=Omit<ApprovedIntent,'wire'> & {wire:string;review:string}
function decodeSignature(value:string){
 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
 if(!value||value.length>88)throw Error('Invalid submission identifier')
 let n=0n
 for(const c of value){const digit=alphabet.indexOf(c);if(digit<0)throw Error('Invalid submission identifier');n=n*58n+BigInt(digit)}
 const bytes:number[]=[]
 while(n){bytes.push(Number(n%256n));n/=256n}
 return Uint8Array.from([...new Array(value.match(/^1*/)?.[0].length??0).fill(0),...bytes.reverse()])
}
export function Authorize({approval}:{approval:ClientApproval}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
 async function run(){
   const wallet=executionWallet()
   if(!wallet||busy)return
   setBusy(true)
   try{
     const store=recoveryStore(localStorage)
     await authorizeIntent(wallet,{...approval,wire:Uint8Array.from(atob(approval.wire),c=>c.charCodeAt(0))},{
       authorized:async()=>{
         if(process.env.NEXT_PUBLIC_LIVE_EXECUTION_ENABLED!=='true'||wallet!==executionWallet())return false
         const r=await fetch('/api/execution?review='+encodeURIComponent(approval.review),{cache:'no-store'})
         return r.ok&&(await r.json()).authorizationAvailable===true
       },
       persist:store.persist,
       submit:async(_,bytes)=>{
         const r=await fetch('/api/execution',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({review:approval.review,wire:btoa(String.fromCharCode(...bytes))})})
         if(!r.ok)throw Error('Submission outcome requires reconciliation')
         return decodeSignature((await r.json()).signature)
       }
     })
     setMessage('Signature recorded. Check chain and keeper status in Activity.')
   }catch(e){setMessage(e instanceof Error?e.message:'Authorization unavailable')}
   finally{setBusy(false)}
 }
 return <div><button disabled={busy} onClick={run}>Authorize reviewed transaction</button><p role="status">{message}</p></div>
}
