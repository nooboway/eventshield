'use client'
import {Authorize,type ClientApproval} from './authorize'
import {useState} from 'react'
export function Prepare({payload,label}:{payload:Record<string,unknown>;label:string}){
 const [approval,setApproval]=useState<ClientApproval|null>(null)
 const [review,setReview]=useState('')
 const [busy,B]=useState(false),[result,R]=useState('')
 async function run(){B(true);R('');setReview('');setApproval(null)
 try{const res=await fetch('/api/prepare',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),body=await res.json()
 if(res.ok&&body.approval)setApproval(body.approval)
 if(res.ok)setReview(JSON.stringify({custody:body.details.custody,signatures:body.details.signatures,funding:body.details.funding,exit:body.details.exit?{reasons:body.details.exit.reasons,proceedsMicro:body.details.exit.proceedsMicro}:undefined,quote:body.details.quote,finances:body.details.finances,feePayer:body.details.feePayer,signers:body.details.requiredSigners,programs:body.details.instructions.map((i:{program:string})=>i.program),tokenEffects:body.details.tokenEffects,simulationError:body.details.simulationError,authorization:body.details.authorization},null,2))
 R(res.ok?'Unsigned transaction prepared · '+body.details.instructions.length+' instructions · no signature requested':body.error)
 }catch{R('Preparation unavailable')}finally{B(false)}}
 return <div><button className="secondary" disabled={busy} onClick={run}>{busy?'Preparing…':label}</button><p role="status">{result}</p>{review&&<details><summary>Transaction inspection</summary><pre>{review}</pre></details>}{approval&&<Authorize approval={approval}/>}</div>
}





