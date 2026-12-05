'use client'
import {Authorize,type ClientApproval} from './authorize'
import {useState} from 'react'
export function CollateralReview({owner}:{owner:string}){
 const [action,setAction]=useState('register'),[amount,setAmount]=useState(''),[result,setResult]=useState(''),[busy,setBusy]=useState(false)
 const [approval,setApproval]=useState<ClientApproval|null>(null)
 async function inspect(){
   setBusy(true);setResult('');setApproval(null)
   try{
     const res=await fetch('/api/phoenix-inspection',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({owner,action,amount})})
     const r=await res.json()
     setApproval(r.approval??null)
     if(res.ok&&r.registrationReview){
       const v=r.registrationReview
       setResult([v.verified?'Verified registration simulation':'Registration verification incomplete',
         'Total wallet expenditure: '+(v.totalLamports===null?'unavailable':(v.totalLamports/1e9).toFixed(9)+' SOL'),
         'Rent: '+v.rentLamports+' lamports · network fee: '+v.feeLamports+' lamports',
         'Create Phoenix trader account ('+v.accountBytes+' bytes): '+v.trader,
         'Capability flags: '+v.capabilityFlags+' (expected 62). Grant targets: limit orders, market orders, risk-increasing and risk-reducing trades, collateral deposits and withdrawals.',
         'Wallet fee payer and Phoenix co-signer: '+v.signers.join(' · ')].join('\n'))
     }else setResult(res.ok?JSON.stringify({capabilityFlags:r.capabilityFlags,blocker:r.blocker,sequence:r.sequence,feeLamports:r.fee.value,simulationError:r.details.simulationError,accounts:r.details.accounts,programs:r.details.instructions.map((i:{program:string})=>i.program)},null,2):r.error)
   }catch{setResult('Phoenix inspection unavailable')}finally{setBusy(false)}
 }
 return <details><summary>Inspect Phoenix registration, collateral or closure</summary><label>Action<select value={action} onChange={e=>{setAction(e.target.value);setResult('');setApproval(null)}}>
 <option value="register">Register trader</option><option value="deposit">Deposit collateral</option><option value="reduce">Close BTC position (reduce-only)</option><option value="withdraw">Request collateral withdrawal</option></select></label>
 {(action==='deposit'||action==='withdraw')&&<label>Amount (USDC)<input value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
 <button className="secondary" disabled={busy} onClick={inspect}>Inspect unsigned transaction</button><pre role="status">{result}</pre>{approval&&<Authorize approval={approval}/>}</details>
}
