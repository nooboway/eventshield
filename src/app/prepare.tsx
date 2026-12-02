'use client'
import {useState} from 'react'
export function Prepare({payload,label}:{payload:Record<string,unknown>;label:string}){
 const [busy,B]=useState(false),[result,R]=useState('')
 async function run(){B(true);R('')
 try{const res=await fetch('/api/prepare',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),body=await res.json()
 R(res.ok?'Unsigned transaction prepared · '+body.details.instructions.length+' instructions · no signature requested':body.error)
 }catch{R('Preparation unavailable')}finally{B(false)}}
 return <div><button className="secondary" disabled={busy} onClick={run}>{busy?'Preparing…':label}</button><p role="status">{result}</p></div>
}
