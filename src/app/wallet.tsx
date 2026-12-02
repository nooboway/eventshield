'use client'

import { useEffect, useRef, useState } from 'react'
import { getWallets } from '@wallet-standard/app'
import { walletBrowserUrl } from './wallet-link'

type Wallet = ReturnType<ReturnType<typeof getWallets>['get']>[number]
type Account = { address: string }
type Connect = { connect(): Promise<{ accounts: readonly Account[] }> }
type Disconnect = { disconnect(): Promise<void> }
type Events = { on(event: 'change', listener: (change: { accounts?: readonly Account[] }) => void): () => void }

let selectedWallet:Wallet|null=null
export const executionWallet=()=>selectedWallet
let registered = false

export default function Wallet({onAccount}:{onAccount:(address:string)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [menu,setMenu] = useState(false)
  const [wallets, setWallets] = useState<readonly Wallet[]>([])
  const [mobile, setMobile] = useState(false)
  const [active, setActive] = useState<Wallet | null>(null)
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const registry = getWallets()
    const refresh = () => setWallets(registry.get().filter(w => w.chains.includes('solana:mainnet') && !!w.features['standard:connect']))
    if (/Android/i.test(navigator.userAgent) && !registered) {
      import('@solana-mobile/wallet-standard-mobile').then(({registerMwa}) => {
        if (registered) return
        registerMwa({appIdentity:{name:'EventShield',uri:location.origin,icon:'/wallet-icon.svg'},chains:['solana:mainnet']})
        registered = true
      }).catch(() => setMessage('Mobile wallet adapter unavailable. Choose an available wallet below.'))
    }
    refresh()
    setMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    const offRegister = registry.on('register', refresh)
    const offUnregister = registry.on('unregister', refresh)
    return () => { offRegister(); offUnregister() }
  }, [])

  useEffect(() => {
    if (!active) return
    const events = active.features['standard:events'] as Events | undefined
    return events?.on('change', ({ accounts }) => {
      if (!accounts) return
      setAddress(accounts[0]?.address ?? '')
      if (!accounts.length) setActive(null)
    })
  }, [active])

  useEffect(()=>{selectedWallet=active;return ()=>{selectedWallet=null}},[active,address])
  useEffect(()=>onAccount(address),[address,onAccount])

  async function connect(wallet: Wallet) {
    setMessage('')
    setBusy(true)
    try {
      const feature = wallet.features['standard:connect'] as Connect
      const { accounts } = await feature.connect()
      if (!accounts[0]) throw Error('The wallet did not share an account.')
      setAddress(accounts[0].address)
      setActive(wallet)
      setMenu(false)
      dialog.current?.close()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Connection was cancelled.')
    } finally { setBusy(false) }
  }

  async function disconnect() {
    if (!active) return
    setBusy(true)
    setMessage('')
    try {
      const feature = active.features['standard:disconnect'] as Disconnect | undefined
      await feature?.disconnect()
      setActive(null)
      setAddress('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not disconnect. Please try again.')
    } finally { setBusy(false) }
  }

  return <div className="wallet">
    
    
    {active ? <>
      <button aria-expanded={menu} title={address} onClick={()=>setMenu(!menu)}>{address.slice(0,4)}…{address.slice(-4)} ▾</button>
      {menu && <div><button onClick={async()=>{
        try { await navigator.clipboard.writeText(address); setMessage('Address copied'); setMenu(false) }
        catch { setMessage('Copy this address: '+address) }
      }}>Copy Address</button><button disabled={busy} onClick={disconnect}>Disconnect</button></div>}
    </> : <button disabled={busy} onClick={()=>{
      setMessage('')
      const only = wallets[0]
      if (wallets.length===1) void connect(only)
      else dialog.current?.showModal()
    }}>{busy?'Connecting…':'Connect Wallet'}</button>}
    <dialog ref={dialog} aria-labelledby="picker-title">
      <h2 id="picker-title">Choose a wallet</h2>
      {wallets.map((w,i)=><p key={w.name+i}><button disabled={busy} onClick={()=>connect(w)}>
        <img src={w.icon} width="24" height="24" alt="" /> {w.name}
      </button></p>)}
      {!wallets.length && (['Phantom','Solflare'] as const).map(name=><p key={name}>
        <a href={mobile ? walletBrowserUrl(name,new URL(window.location.href)) : name==='Phantom'?'https://phantom.com/download':'https://www.solflare.com/download/'}>
          {mobile?'Open in':'Install'} {name}
        </a></p>)}
      <button onClick={()=>dialog.current?.close()}>Close</button>
      {message && <p role="status">{message}</p>}
    </dialog>
    {message && !dialog.current?.open && <p role="status">{message}</p>}
  </div>
}



