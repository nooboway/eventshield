'use client'
import {useEffect,useMemo,useRef,useState} from 'react'
import {WalletReadyState,type Adapter} from '@solana/wallet-adapter-base'
import {useWallet} from '@solana/wallet-adapter-react'
import {walletBrowserUrl,type WalletName} from './wallet-link'
import {useEventShieldWallet} from './wallet-provider'

const PHANTOM_ICON='data:image/svg+xml;utf8,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#AB9FF2"/><path fill="#FFFDF8" d="M110.6 64.9c0-28.4-21.5-50.2-49.7-50.2-29 0-50.2 22.8-50.2 51.3 0 21.1 10.7 37.9 28.4 45.2 4.1 1.7 8.4-.9 8.4-5.3v-5.7c0-2.6 2.1-4.8 4.8-4.8h2.6c2.6 0 4.8 2.1 4.8 4.8v4.3c0 3.7 3.7 6.3 7.2 5 24.4-8.8 43.7-26.2 43.7-44.6ZM49 62.3c-4.3 0-7.8-4.1-7.8-9.2s3.5-9.2 7.8-9.2 7.8 4.1 7.8 9.2-3.5 9.2-7.8 9.2Zm25.5 0c-4.3 0-7.8-4.1-7.8-9.2s3.5-9.2 7.8-9.2 7.8 4.1 7.8 9.2-3.5 9.2-7.8 9.2Z"/></svg>'
)
const SOLFLARE_ICON='data:image/svg+xml;utf8,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#FC822B"/><path fill="#FFF" d="M64 22c-16 14-27 29-27 45 0 16 12 29 27 39 15-10 27-23 27-39 0-16-11-31-27-45Zm0 64c-10-6-15-14-15-22 0-9 6-18 15-26 9 8 15 17 15 26 0 8-5 16-15 22Z"/></svg>'
)

const FALLBACK_WALLETS:{name:WalletName;icon:string;downloadUrl:string}[]=[
  {name:'Phantom',icon:PHANTOM_ICON,downloadUrl:'https://phantom.com/download'},
  {name:'Solflare',icon:SOLFLARE_ICON,downloadUrl:'https://www.solflare.com/download/'},
]

export default function Wallet({onAccount}:{onAccount:(address:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [menu,setMenu]=useState(false)
  const {wallets:adapterWallets}=useWallet()
  const {
    address,
    walletName,
    capability,
    capabilityLabel,
    connected,
    connecting,
    isMobile,
    crossBrowserHint,
    statusMessage,
    setStatusMessage,
    connectMobile,
    selectAndConnect,
    disconnect,
    cancelConnect,
  }=useEventShieldWallet()

  useEffect(()=>{
    onAccount(address)
  },[address,onAccount])

  const detectedAdapters=useMemo(()=>{
    const seen=new Set<string>()
    return adapterWallets.filter(w=>{
      const key=w.adapter.name.toLowerCase()
      if(seen.has(key))return false
      const ready=w.readyState===WalletReadyState.Installed||w.readyState===WalletReadyState.Loadable
      if(!ready)return false
      // On mobile browsers where SolflareWalletAdapter is Loadable (not Installed), prefer cross-app universal link unless SolflareApp/extension is actually injected.
      if(isMobile&&key==='solflare'&&w.readyState!==WalletReadyState.Installed){
        const hasInjected=typeof window!=='undefined'&&Boolean((window as Window&{SolflareApp?:unknown;solflare?:unknown}).SolflareApp||(window as Window&{solflare?:unknown}).solflare)
        if(!hasInjected)return false
      }
      seen.add(key)
      return true
    })
  },[adapterWallets,isMobile])

  const missingPrimary=useMemo(
    ()=>FALLBACK_WALLETS.filter(f=>!detectedAdapters.some(w=>w.adapter.name.toLowerCase()===f.name.toLowerCase())),
    [detectedAdapters]
  )

  function openPicker(){
    setMenu(false)
    setStatusMessage('')
    dialog.current?.showModal()
  }

  async function handleAdapterSelect(name:Adapter['name']){
    dialog.current?.close()
    await selectAndConnect(name)
  }

  function handleMobileSelect(name:WalletName){
    dialog.current?.close()
    connectMobile(name)
  }

  async function handleDisconnect(){
    setMenu(false)
    await disconnect()
  }

  function adapterTag(name:string,readyState:WalletReadyState){
    if(name==='WalletConnect')return 'Session (Solflare & compatible)'
    return readyState===WalletReadyState.Installed?'Detected':'Available'
  }

  return (
    <div className="wallet">
      {connected?(
        <>
          <button
            type="button"
            title={address}
            aria-expanded={menu}
            onClick={()=>setMenu(!menu)}
          >
            {address.slice(0,4)}…{address.slice(-4)}
            {capability==='read-only'&&<span className="wallet-badge">Read-only</span>}
            {' ▾'}
          </button>
          {menu&&(
            <div className="wallet-menu">
              <div className="wallet-meta">
                <strong>{walletName}</strong>
                <span>{capabilityLabel}</span>
              </div>
              <button
                type="button"
                onClick={()=>navigator.clipboard.writeText(address).then(()=>setStatusMessage('Address copied.'),()=>setStatusMessage(address))}
              >
                Copy Address
              </button>
              <button type="button" onClick={openPicker}>
                Switch Wallet
              </button>
              <button type="button" onClick={handleDisconnect}>
                Disconnect
              </button>
            </div>
          )}
        </>
      ):connecting?(
        <button type="button" onClick={cancelConnect}>Cancel connection</button>
      ):(
        <button type="button" onClick={openPicker}>Connect Wallet</button>
      )}

      <dialog ref={dialog} aria-labelledby="picker-title">
        <div className="wallet-dialog-head">
          <h2 id="picker-title">Connect a Solana wallet</h2>
          <button type="button" className="wallet-close" aria-label="Close" onClick={()=>dialog.current?.close()}>×</button>
        </div>

        <div className="wallet-list">
          {detectedAdapters.map(w=>(
            <button
              key={w.adapter.name}
              type="button"
              className="wallet-option"
              onClick={()=>void handleAdapterSelect(w.adapter.name)}
            >
              <img alt="" src={w.adapter.icon} width="28" height="28"/>
              <span>{w.adapter.name}</span>
              <small>{adapterTag(w.adapter.name,w.readyState)}</small>
            </button>
          ))}

          {missingPrimary.map(w=>isMobile?(
            <button
              key={w.name}
              type="button"
              className="wallet-option"
              onClick={()=>handleMobileSelect(w.name)}
            >
              <img alt="" src={w.icon} width="28" height="28"/>
              <span>{w.name}</span>
              <small>Cross-app (default browser)</small>
            </button>
          ):(
            <a
              key={w.name}
              className="wallet-option"
              href={w.downloadUrl}
              target="_blank"
              rel="noreferrer"
            >
              <img alt="" src={w.icon} width="28" height="28"/>
              <span>{w.name}</span>
              <small>Install ↗</small>
            </a>
          ))}
        </div>

        {isMobile&&typeof location!=='undefined'&&(
          <div className="wallet-fallback">
            <p className="wallet-note">
              Using a non-default browser on iOS? Open EventShield inside your wallet&apos;s browser for direct in-app connection and signing:
            </p>
            <div className="wallet-list">
              {FALLBACK_WALLETS.map(w=>(
                <a key={w.name} className="wallet-option" href={walletBrowserUrl(w.name,new URL(location.href))}>
                  <img alt="" src={w.icon} width="24" height="24"/>
                  <span>Open in {w.name} browser</span>
                  <small>In-app ↗</small>
                </a>
              ))}
            </div>
          </div>
        )}
      </dialog>

      {statusMessage&&(
        <small role="status">
          {statusMessage}
          {crossBrowserHint&&isMobile&&typeof location!=='undefined'&&(
            <span className="wallet-recovery-links">
              {' '}
              <a href={walletBrowserUrl('Phantom',new URL(location.href))}>Open in Phantom</a>
              {' · '}
              <a href={walletBrowserUrl('Solflare',new URL(location.href))}>Open in Solflare</a>
            </span>
          )}
        </small>
      )}
    </div>
  )
}
