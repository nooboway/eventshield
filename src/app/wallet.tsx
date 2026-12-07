'use client'
import {useEffect,useMemo,useRef,useState} from 'react'
import {WalletReadyState,type Adapter} from '@solana/wallet-adapter-base'
import {useWallet} from '@solana/wallet-adapter-react'
import {SolflareWalletAdapter} from '@solana/wallet-adapter-solflare'
import {walletBrowserUrl,type WalletName} from './wallet-link'
import {useEventShieldWallet} from './wallet-provider'
import {PixelArrow} from './slopscan-chrome'

// Official Phantom icon (brand mark)
const PHANTOM_ICON='data:image/svg+xml;utf8,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#AB9FF2"/><path fill="#FFFDF8" d="M110.6 64.9c0-28.4-21.5-50.2-49.7-50.2-29 0-50.2 22.8-50.2 51.3 0 21.1 10.7 37.9 28.4 45.2 4.1 1.7 8.4-.9 8.4-5.3v-5.7c0-2.6 2.1-4.8 4.8-4.8h2.6c2.6 0 4.8 2.1 4.8 4.8v4.3c0 3.7 3.7 6.3 7.2 5 24.4-8.8 43.7-26.2 43.7-44.6ZM49 62.3c-4.3 0-7.8-4.1-7.8-9.2s3.5-9.2 7.8-9.2 7.8 4.1 7.8 9.2-3.5 9.2-7.8 9.2Zm25.5 0c-4.3 0-7.8-4.1-7.8-9.2s3.5-9.2 7.8-9.2 7.8 4.1 7.8 9.2-3.5 9.2-7.8 9.2Z"/></svg>'
)

export default function Wallet({onAccount,onOpenActivity,activityOpen}:{onAccount:(address:string)=>void;onOpenActivity?:()=>void;activityOpen?:boolean}){
  const dialogRef=useRef<HTMLDialogElement>(null)
  const menuWrapRef=useRef<HTMLDivElement>(null)
  const [menuOpen,setMenuOpen]=useState(false)
  const [pickerRequested,setPickerRequested]=useState(false)
  const {wallets:adapterWallets}=useWallet()
  const solflareIcon=useMemo(()=>new SolflareWalletAdapter().icon,[])

  const primaryWallets=useMemo<{name:WalletName;icon:string;downloadUrl:string}[]>(()=>[
    {name:'Phantom',icon:PHANTOM_ICON,downloadUrl:'https://phantom.com/download'},
    {name:'Solflare',icon:solflareIcon,downloadUrl:'https://www.solflare.com/download/'},
  ],[solflareIcon])

  const {
    machine,
    mounted,
    address,
    walletName,
    walletIcon,
    capability,
    capabilityLabel,
    connected,
    connecting,
    isMobile,
    notice,
    clearNotice,
    setNotice,
    preparedConnects,
    openPicker,
    closePicker,
    commitMobileConnect,
    selectAndConnect,
    disconnect,
    cancelConnect,
  }=useEventShieldWallet()

  useEffect(()=>{
    onAccount(address)
  },[address,onAccount])

  // Sync dialog open/close cleanly with state machine (stays open in waiting state!)
  const shouldShowModal=pickerRequested||machine.phase==='selecting'||machine.phase==='connecting'
  useEffect(()=>{
    const el=dialogRef.current
    if(!el)return
    if(shouldShowModal){
      if(!el.open)el.showModal()
    }else if(el.open){
      el.close()
    }
  },[shouldShowModal])

  // Close account menu on outside click or Escape key
  useEffect(()=>{
    if(!menuOpen)return
    const onPointerDown=(e:MouseEvent)=>{
      if(menuWrapRef.current&&!menuWrapRef.current.contains(e.target as Node)){
        setMenuOpen(false)
      }
    }
    const onKeyDown=(e:KeyboardEvent)=>{
      if(e.key==='Escape')setMenuOpen(false)
    }
    document.addEventListener('mousedown',onPointerDown)
    document.addEventListener('keydown',onKeyDown)
    return ()=>{
      document.removeEventListener('mousedown',onPointerDown)
      document.removeEventListener('keydown',onKeyDown)
    }
  },[menuOpen])

  // Hydration-safe adapter list: empty until mounted so SSR & initial client render match identically
  const detectedAdapters=useMemo(()=>{
    if(!mounted)return []
    const seen=new Set<string>()
    return adapterWallets.filter(w=>{
      const key=w.adapter.name.toLowerCase()
      if(seen.has(key))return false
      const ready=w.readyState===WalletReadyState.Installed||w.readyState===WalletReadyState.Loadable
      if(!ready)return false
      if(isMobile&&key==='solflare'&&w.readyState!==WalletReadyState.Installed){
        const hasInjected=typeof window!=='undefined'&&Boolean((window as Window&{SolflareApp?:unknown;solflare?:unknown}).SolflareApp||(window as Window&{solflare?:unknown}).solflare)
        if(!hasInjected)return false
      }
      seen.add(key)
      return true
    })
  },[adapterWallets,isMobile,mounted])

  const missingPrimary=useMemo(
    ()=>primaryWallets.filter(f=>!detectedAdapters.some(w=>w.adapter.name.toLowerCase()===f.name.toLowerCase())),
    [primaryWallets,detectedAdapters]
  )

  function handleOpenPicker(){
    setMenuOpen(false)
    setPickerRequested(true)
    openPicker()
  }

  function handleCloseModal(){
    setPickerRequested(false)
    if(machine.phase==='connecting'){
      cancelConnect()
    }else{
      closePicker()
    }
  }

  function handleAdapterSelect(name:Adapter['name']){
    setPickerRequested(false)
    selectAndConnect(name)
  }

  function handleMobileAnchorClick(name:WalletName){
    setPickerRequested(false)
    commitMobileConnect(name)
  }

  async function handleDisconnect(){
    setMenuOpen(false)
    await disconnect()
  }

  const activeIcon=walletIcon||(walletName==='Phantom'?PHANTOM_ICON:walletName==='Solflare'?solflareIcon:'')
  const bannerMessage=machine.phase==='error'?machine.message:notice
  const showRecoveryLinks=machine.phase==='error'&&machine.recoverableViaInAppBrowser&&mounted&&isMobile

  return (
    <div className="wallet" ref={menuWrapRef}>
      {connected?(
        <>
          <button
            type="button"
            className="wallet-trigger"
            title={address}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={()=>setMenuOpen(v=>!v)}
          >
            {activeIcon&&<img src={activeIcon} alt="" width="18" height="18" className="wallet-trigger-icon"/>}
            <span>{address.slice(0,4)}…{address.slice(-4)}</span>
            {capability==='read-only'&&<span className="wallet-badge">Read-only</span>}
            <span aria-hidden="true">▾</span>
          </button>
          {menuOpen&&(
            <div className="wallet-menu" role="menu">
              <div className="wallet-meta">
                <div className="wallet-meta-row">
                  {activeIcon&&<img src={activeIcon} alt="" width="20" height="20"/>}
                  <strong>{walletName}</strong>
                </div>
                <span>{capabilityLabel}</span>
              </div>
              {onOpenActivity&&(
                <button
                  type="button"
                  role="menuitem"
                  onClick={()=>{
                    setMenuOpen(false)
                    onOpenActivity()
                  }}
                >
                  {activityOpen?'Back to journey':'Wallet & activity'}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={()=>{
                  setMenuOpen(false)
                  navigator.clipboard.writeText(address).then(()=>setNotice('Address copied.'),()=>setNotice(address))
                }}
              >
                Copy Address
              </button>
              <button type="button" role="menuitem" onClick={handleOpenPicker}>
                Switch Wallet
              </button>
              <button type="button" role="menuitem" onClick={handleDisconnect}>
                Disconnect
              </button>
              <p className="wallet-menu-hint">To switch accounts within {walletName}, switch inside the wallet app.</p>
            </div>
          )}
        </>
      ):connecting?(
        <button type="button" onClick={handleOpenPicker}>Connecting…</button>
      ):(
        <button type="button" className="wallet-connect-btn" onClick={handleOpenPicker}>
          <span>Connect Wallet</span>
          <PixelArrow color="currentColor" size={11} />
        </button>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby="picker-title"
        onCancel={e=>{e.preventDefault();handleCloseModal()}}
      >
        {machine.phase==='connecting'?(
          <div className="wallet-waiting">
            <div className="wallet-dialog-head">
              <h2 id="picker-title">Waiting for {machine.walletName}</h2>
              <button type="button" className="wallet-close" aria-label="Close" onClick={handleCloseModal}>×</button>
            </div>
            <p className="wallet-note">
              {machine.transport==='mobile-deeplink'
                ?(machine.relayed
                  ?'Approve the request in '+machine.walletName+', then switch back to this browser tab. EventShield will finish automatically.'
                  :'Approve the request in '+machine.walletName+' to return to EventShield.')
                :'Confirm the connection prompt in '+machine.walletName+'.'}
            </p>
            <div className="wallet-waiting-actions">
              <button type="button" className="secondary" onClick={handleCloseModal}>Cancel connection</button>
            </div>
          </div>
        ):(
          <>
            <div className="wallet-dialog-head">
              <h2 id="picker-title">Connect a Solana wallet</h2>
              <button type="button" className="wallet-close" aria-label="Close" onClick={handleCloseModal}>×</button>
            </div>

            <div className="wallet-list">
              {detectedAdapters.map(w=>(
                <button
                  key={w.adapter.name}
                  type="button"
                  className="wallet-option"
                  onClick={()=>handleAdapterSelect(w.adapter.name)}
                >
                  <img alt="" src={w.adapter.icon} width="28" height="28"/>
                  <span>{w.adapter.name}</span>
                  <small>{w.readyState===WalletReadyState.Installed?'Detected':'Available'}</small>
                </button>
              ))}

              {mounted&&missingPrimary.map(w=>isMobile&&preparedConnects[w.name]?(
                <a
                  key={w.name}
                  className="wallet-option"
                  href={preparedConnects[w.name]!.url}
                  onClick={()=>handleMobileAnchorClick(w.name)}
                >
                  <img alt="" src={w.icon} width="28" height="28"/>
                  <span>{w.name}</span>
                  <small>Open app</small>
                </a>
              ):!isMobile?(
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
              ):null)}
            </div>

            {mounted&&isMobile&&typeof location!=='undefined'&&(
              <details className="wallet-fallback">
                <summary>Having trouble returning to this browser?</summary>
                <p className="wallet-note">
                  If your browser cannot receive the wallet return directly, you can open EventShield inside your wallet&apos;s built-in browser as an alternative:
                </p>
                <div className="wallet-list">
                  {primaryWallets.map(w=>(
                    <a key={w.name} className="wallet-option" href={walletBrowserUrl(w.name,new URL(location.href))}>
                      <img alt="" src={w.icon} width="24" height="24"/>
                      <span>Open in {w.name} browser</span>
                      <small>Alternative ↗</small>
                    </a>
                  ))}
                </div>
              </details>
            )}
          </>
        )}
      </dialog>

      {bannerMessage&&(
        <div className="wallet-toast" role="status" aria-live="polite">
          <span>
            {bannerMessage}
            {showRecoveryLinks&&typeof location!=='undefined'&&(
              <span className="wallet-recovery-links">
                {' '}
                <a href={walletBrowserUrl('Phantom',new URL(location.href))}>Open in Phantom</a>
                {' · '}
                <a href={walletBrowserUrl('Solflare',new URL(location.href))}>Open in Solflare</a>
              </span>
            )}
          </span>
          <button type="button" className="wallet-toast-close" aria-label="Dismiss message" onClick={clearNotice}>×</button>
        </div>
      )}
    </div>
  )
}
