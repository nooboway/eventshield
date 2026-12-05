import {useEffect,useState} from 'react'
export function useRead<T>(query:string){
 const [state,set]=useState<{key:string;data?:T;error?:string}>({key:''})
 const price=query.startsWith('view=reference&')
 useEffect(()=>{
  if(!query)return
  let current=true
  const ctrl=new AbortController()
  const fail=(error:string)=>{if(current)set(prev=>({key:query,data:price?prev.data:undefined,error}))}
  const timer=setTimeout(()=>{fail('Request timed out. Tap Refresh to retry.');current=false;ctrl.abort()},20000)
  fetch('/api/workspace?'+query,{signal:ctrl.signal,cache:'no-store'}).then(async r=>{
   if(!r.ok){const body=await r.json().catch(()=>null);throw Error(body?.error??'Market data service returned HTTP '+r.status)}
   const data=await r.json()
   if(price&&(!Number.isFinite(Number(data?.price))||Number(data.price)<=0||!Number.isFinite(data.at)))throw Error('BTC price unavailable from the venue.')
   if(current)set({key:query,data})
  }).catch(e=>fail(e instanceof Error?e.message:'Request failed. Tap Refresh.')).finally(()=>clearTimeout(timer))
  return ()=>{current=false;clearTimeout(timer);ctrl.abort()}
 },[query,price])
 if(state.key===query)return {...state,stale:!!state.data&&!!state.error}
 return {key:query,data:price?state.data:undefined,error:undefined,stale:price&&!!state.data}
}
