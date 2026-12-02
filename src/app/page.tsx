'use client'
import {useState} from 'react'
import {getWallets} from '@wallet-standard/app'
export default function Page(){
  const [status,setStatus]=useState('Disconnected')
  async function connect(name:string){
    try{
      const wallet=getWallets().get().find(w=>w.name===name && w.chains.includes('solana:mainnet'))
      const feature=wallet?.features['standard:connect'] as {connect?:()=>Promise<{accounts:readonly {address:string}[]}>}|undefined
      if(!feature?.connect) throw Error(name+' unavailable')
      const result=await feature.connect()
      setStatus(result.accounts[0]?.address??'No account connected')
    }catch(e){setStatus(String(e))}
  }
  return <main><h1>EventShield</h1><p>Day 1 wallet connectivity</p>{['Phantom','Solflare'].map(n=><button key={n} onClick={()=>connect(n)}>Connect {n}</button>)}<p role="status">{status}</p></main>
}

