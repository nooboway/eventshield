'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {getWallets} from '@wallet-standard/app'
import type {Wallet as StandardWallet} from '@wallet-standard/base'
import {walletBrowserUrl,type WalletName} from './wallet-link'
import {cancelReturn,connectUrl,consumeReturn} from './wallet-return'
type Account=StandardWallet['accounts'][number]
type Provider={publicKey?:{toString():string}|null;connect():Promise<unknown>;disconnect():Promise<void>;on?(event:string,fn:(value?:unknown)=>void):unknown;off?(event:string,fn:(value?:unknown)=>void):unknown;removeListener?(event:string,fn:(value?:unknown)=>void):unknown}
type Injected=Window&{solflare?:Provider&{isSolflare?:boolean};SolflareApp?:unknown;phantom?:{solana?:Provider};solana?:Provider&{isPhantom?:boolean}}
type Session={name:string;address:string;standard?:StandardWallet;provider?:Provider}
let selectedWallet:StandardWallet|null=null
export const executionWallet=()=>selectedWallet
let mwa=false
const key='eventshield:standard-wallet'
const account=(accounts:readonly Account[])=>accounts.find(a=>a.chains.includes('solana:mainnet'))
function providers(){
 const w=window as Injected
 return {Phantom:w.phantom?.solana??(w.solana?.isPhantom?w.solana:undefined),Solflare:typeof w.solflare?.connect==='function'?w.solflare:undefined}
}
export default function Wallet({onAccount}:{onAccount:(address:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),generation=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
 const [wallets,list]=useState<readonly StandardWallet[]>([]),[mobile,isMobile]=useState(false),[busy,wait]=useState(false),[session,setSession]=useState<Session|null>(null),[menu,setMenu]=useState(false),[message,note]=useState('')
 const finish=useCallback((s:Session|null)=>{
  clearTimeout(timer.current);selectedWallet=s?.standard??null;setSession(s);onAccount(s?.address??'');wait(false);setMenu(false)
  try{
   if(s?.standard)localStorage.setItem(key,s.name);else localStorage.removeItem(key)
   if(s&&!s.standard)sessionStorage.setItem('eventshield:shared-account',JSON.stringify({name:s.name,address:s.address,injected:!!s.provider}))
   else sessionStorage.removeItem('eventshield:shared-account')
  }catch{}
 },[onAccount])
 useEffect(()=>{
  let alive=true,off:(()=>void)[]=[]
  try{
   let returned:ReturnType<typeof consumeReturn>=null
   try{returned=consumeReturn()}catch(e){note(e instanceof Error?e.message:'Could not restore wallet response.')}
   if(returned){finish(returned);note('Address connected for portfolio and unsigned review.')}
   if(!returned){
    const shared=JSON.parse(sessionStorage.getItem('eventshield:shared-account')??'null')
    if(shared&&(shared.name==='Phantom'||shared.name==='Solflare')){
     const p=providers()[shared.name as WalletName]
     if(shared.injected&&p?.publicKey)finish({name:shared.name,address:p.publicKey.toString(),provider:p})
     else if(!shared.injected){finish({name:shared.name,address:shared.address});note('Previously shared address · read-only')}
    }
   }
   const registry=getWallets()
   let resume:StandardWallet|undefined
   const refresh=()=>{
    if(!alive)return
    const found=registry.get().filter(w=>w.chains.includes('solana:mainnet')&&!!w.features['standard:connect'])
    list(found)
    if(selectedWallet&&!found.includes(selectedWallet)){finish(null);note('Wallet disconnected.')}
    if(!returned&&!generation.current&&!selectedWallet){
     const w=found.find(x=>x.name===localStorage.getItem(key)&&account(x.accounts))
     if(w)finish({name:w.name,address:account(w.accounts)!.address,standard:w})
     else{
      const saved=found.find(item=>item.name===localStorage.getItem(key))
      if(saved&&saved!==resume){
       resume=saved
       const feature=saved.features['standard:connect'] as {connect:(options:{silent:boolean})=>Promise<{accounts:readonly Account[]}>}
       feature.connect({silent:true}).then(result=>{
        const a=account(result.accounts)
        if(a&&alive&&!generation.current&&!selectedWallet&&registry.get().includes(saved))finish({name:saved.name,address:a.address,standard:saved})
       }).catch(()=>{})
      }
     }
    }
   }
   off=[registry.on('register',refresh),registry.on('unregister',refresh)]
   refresh()
   if(/Android/i.test(navigator.userAgent)&&!mwa)import('@solana-mobile/wallet-standard-mobile').then(({registerMwa})=>{
    if(!mwa){registerMwa({appIdentity:{name:'EventShield',uri:location.origin,icon:'/wallet-icon.svg'},chains:['solana:mainnet']});mwa=true}
   }).catch(()=>{})
  }catch(e){note(e instanceof Error?e.message:'Wallet discovery unavailable.')}
  isMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))
  return ()=>{alive=false;off.forEach(f=>f());clearTimeout(timer.current);selectedWallet=null}
 },[finish])
 useEffect(()=>{
  if(!session)return
  const w=session.standard,p=session.provider
  const changed=(addr?:string)=>{if(!addr){finish(null);note('Wallet disconnected.')}else finish({...session,address:addr})}
  if(w){
   const events=w.features['standard:events'] as {on:(type:'change',f:(v:{accounts?:readonly Account[]})=>void)=>()=>void}|undefined
   return events?.on('change',v=>{if(v.accounts)changed(account(v.accounts)?.address)})
  }
  if(p){
   const switchAccount=(v?:unknown)=>changed(v==null?undefined:String(v)),end=()=>changed()
   p.on?.('accountChanged',switchAccount);p.on?.('disconnect',end)
   return ()=>{const off=p.off??p.removeListener;off?.call(p,'accountChanged',switchAccount);off?.call(p,'disconnect',end)}
  }
 },[session,finish])
 function cancel(){generation.current++;clearTimeout(timer.current);try{cancelReturn()}catch{}wait(false);dialog.current?.close();note('Connection cancelled.')}
 async function connect(name:string,w?:StandardWallet){
  const n=++generation.current
  wait(true);note('Waiting for '+name+'…');dialog.current?.close()
  clearTimeout(timer.current)
  timer.current=setTimeout(()=>{if(n===generation.current){generation.current++;try{cancelReturn()}catch{}wait(false);note('Connection timed out. Open Connect Wallet to retry.')}},120000)
  try{
   let s:Session
   if(w){
    const feature=w.features['standard:connect'] as {connect():Promise<{accounts:readonly Account[]}>}
    const a=account((await feature.connect()).accounts)
    if(!a)throw Error('Wallet did not share a mainnet account.')
    s={name,address:a.address,standard:w}
   }else{
    const injected=providers()[name as WalletName]
    let p:Provider|undefined=injected
    if(!p&&name==='Solflare'&&(window as Injected).SolflareApp){
     const {default:Solflare}=await import('@solflare-wallet/sdk')
     p=new Solflare()
    }
    if(!p){if(!mobile)throw Error('Install the wallet extension and try again.');location.assign(connectUrl(name as WalletName));return}
    const result=await p.connect() as {publicKey?:{toString():string}}|undefined
    const address=p.publicKey?.toString()??result?.publicKey?.toString()
    if(!address)throw Error('Wallet did not share an address.')
    s={name,address,provider:p}
   }
   if(n===generation.current){finish(s);note(s.standard?'':'Address connected for portfolio and unsigned review.')}
  }catch(e){if(n===generation.current){clearTimeout(timer.current);wait(false);note(e instanceof Error?e.message:'Connection cancelled. Try again.')}}
 }
 async function disconnect(){
  generation.current++
  const feature=session?.standard?.features['standard:disconnect'] as {disconnect:()=>Promise<void>}|undefined
  finish(null);note('Disconnected from EventShield.')
  try{await (feature?.disconnect()??session?.provider?.disconnect())}catch{note('Disconnected locally. Check the wallet app to revoke site access.')}
 }
 return <div className="wallet">
 {session?<><button title={session.address} aria-expanded={menu} onClick={()=>setMenu(!menu)}>{session.address.slice(0,4)}…{session.address.slice(-4)} ▾</button>{menu&&<div className="wallet-menu"><button onClick={()=>navigator.clipboard.writeText(session.address).then(()=>note('Address copied.'),()=>note(session.address))}>Copy Address</button><button onClick={disconnect}>Disconnect</button></div>}</>:busy?<button onClick={cancel}>Cancel connection</button>:<button onClick={()=>{note('');dialog.current?.showModal()}}>Connect Wallet</button>}
 <dialog ref={dialog} aria-labelledby="picker-title"><h2 id="picker-title">Choose a wallet</h2>
 {wallets.map((w,i)=><button key={w.name+i} onClick={()=>connect(w.name,w)}><img alt="" src={w.icon} width="24" height="24"/>{w.name}</button>)}
 {(['Phantom','Solflare'] as const).filter(name=>!wallets.some(w=>w.name.toLowerCase()===name.toLowerCase())).map(name=><button key={name} onClick={()=>connect(name)}>{name}</button>)}
 {!mobile&&<p><a href='https://phantom.com/download'>Install Phantom</a><a href='https://www.solflare.com/download/'>Install Solflare</a></p>}
 {mobile&&<details><summary>Open in a wallet browser</summary>{(['Phantom','Solflare'] as const).map(name=><a key={name} href={walletBrowserUrl(name,new URL(location.href))}>Open in {name}</a>)}</details>}
 <button onClick={()=>dialog.current?.close()}>Close</button></dialog>{message&&<small role="status">{message}</small>}</div>
}
