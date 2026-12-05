'use client'
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {WalletError,type Adapter} from '@solana/wallet-adapter-base'
import {WalletProvider as SolanaWalletProvider,useWallet} from '@solana/wallet-adapter-react'
import {WalletModalProvider} from '@solana/wallet-adapter-react-ui'
import {SolflareWalletAdapter} from '@solana/wallet-adapter-solflare'
import type {Wallet as StandardWallet} from '@wallet-standard/base'
import {adapterCapability,adapterToExecutionWallet,type WalletCapability} from './wallet-adapter-bridge'
import {createExecutionPorts,finalizeCrossAppSigning} from './wallet-execution'
import type {WalletName} from './wallet-link'
import {cancelReturn,cancelSignReturn,clearMobileSession,connectUrl,consumeReturn,loadMobileSession,type MobileSession} from './wallet-return'

export type WalletTransport = 'wallet-adapter' | 'mobile-deeplink' | null

export interface EventShieldWalletContextValue {
  address:string
  walletName:string
  transport:WalletTransport
  capability:WalletCapability
  capabilityLabel:string
  connected:boolean
  connecting:boolean
  isMobile:boolean
  statusMessage:string
  setStatusMessage:(message:string)=>void
  executionWallet:StandardWallet|null
  mobileSession:MobileSession|null
  connectMobile:(name:WalletName)=>void
  selectAndConnect:(adapterName:Adapter['name'])=>Promise<void>
  disconnect:()=>Promise<void>
  cancelConnect:()=>void
}

const EventShieldWalletContext=createContext<EventShieldWalletContextValue|null>(null)

let mwaRegistered=false

function detectMobile(){
  if(typeof navigator==='undefined')return false
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
}

function formatWalletError(error:unknown):string{
  if(error instanceof Error){
    const msg=error.message.trim()
    if(/reject|cancel|denied|declined|user closed/i.test(msg))return 'Wallet request cancelled or declined.'
    if(msg)return msg
  }
  return 'Wallet connection failed. Try again.'
}

function EventShieldWalletBridge({
  children,
  adapterError,
  clearAdapterError,
}:{
  children:ReactNode
  adapterError:string
  clearAdapterError:()=>void
}){
  const solana=useWallet()
  const [mobileSession,setMobileSession]=useState<MobileSession|null>(null)
  const [isMobile,setIsMobile]=useState(false)
  const [statusMessage,setStatusMessage]=useState('')
  const [mobileBusy,setMobileBusy]=useState(false)
  const [localConnecting,setLocalConnecting]=useState(false)
  const timerRef=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const generationRef=useRef(0)
  const prevAddressRef=useRef('')

  useEffect(()=>{
    if(adapterError){
      setStatusMessage(adapterError)
      setLocalConnecting(false)
      clearTimeout(timerRef.current)
      clearAdapterError()
    }
  },[adapterError,clearAdapterError])

  // Detect mobile & register Android MWA once
  useEffect(()=>{
    setIsMobile(detectMobile())
    if(typeof navigator!=='undefined'&&/Android/i.test(navigator.userAgent)&&!mwaRegistered){
      import('@solana-mobile/wallet-standard-mobile').then(({registerMwa})=>{
        if(!mwaRegistered){
          registerMwa({
            appIdentity:{name:'EventShield',uri:location.origin,icon:'/wallet-icon.svg'},
            chains:['solana:mainnet'],
          })
          mwaRegistered=true
        }
      }).catch(()=>{})
    }
  },[])

  // Restore mobile cross-app session and process connect / signTransaction return callbacks on mount
  useEffect(()=>{
    let active=true
    let restored:MobileSession|null=null
    try{
      const returned=consumeReturn()
      if(returned){
        restored=returned
        setMobileSession(returned)
        setStatusMessage(returned.name+' connected via cross-app session.')
      }else{
        restored=loadMobileSession()
        if(restored)setMobileSession(restored)
      }
    }catch(error){
      setStatusMessage(formatWalletError(error))
    }

    const sessionForSign=restored
    void finalizeCrossAppSigning(sessionForSign,approval=>createExecutionPorts(
      approval,
      ()=>Boolean(sessionForSign&&sessionForSign.address===approval.owner)
    )).then(result=>{
      if(active&&result){
        setStatusMessage('Signed transaction submitted. Check chain and keeper status in Activity.')
      }
    }).catch(error=>{
      if(active)setStatusMessage(formatWalletError(error))
    })

    return ()=>{active=false;clearTimeout(timerRef.current)}
  },[])

  const adapterAddress=solana.connected&&solana.publicKey?solana.publicKey.toBase58():''
  const adapter=solana.wallet?.adapter??null

  // Account-switch invalidation: when Wallet Adapter connects or changes address, invalidate stale mobile session & pending sign
  useEffect(()=>{
    if(adapterAddress){
      clearTimeout(timerRef.current)
      setLocalConnecting(false)
      setMobileBusy(false)
      if(mobileSession){
        clearMobileSession()
        setMobileSession(null)
      }
    }
    const activeAddr=adapterAddress||mobileSession?.address||''
    if(prevAddressRef.current&&prevAddressRef.current!==activeAddr){
      cancelSignReturn()
    }
    prevAddressRef.current=activeAddr
  },[adapterAddress,mobileSession])

  const transport:WalletTransport=adapterAddress?'wallet-adapter':mobileSession?'mobile-deeplink':null
  const address=adapterAddress||mobileSession?.address||''
  const walletName=adapterAddress?(adapter?.name??'Wallet'):(mobileSession?.name??'')

  const executionWallet=useMemo(
    ()=>transport==='wallet-adapter'?adapterToExecutionWallet(adapter,solana.publicKey):null,
    [transport,adapter,solana.publicKey]
  )

  const capability:WalletCapability=useMemo(()=>{
    if(transport==='wallet-adapter')return adapterCapability(adapter,solana.publicKey)
    if(transport==='mobile-deeplink'&&mobileSession)return 'sign-transaction'
    return 'none'
  },[transport,adapter,solana.publicKey,mobileSession])

  const capabilityLabel=useMemo(()=>{
    if(transport==='wallet-adapter'){
      return capability==='sign-transaction'?'Ready to sign':'Read-only (no v0 signTransaction)'
    }
    if(transport==='mobile-deeplink'){
      return 'Cross-app signing'
    }
    return ''
  },[transport,capability])

  const cancelConnect=useCallback(()=>{
    generationRef.current++
    clearTimeout(timerRef.current)
    try{cancelReturn()}catch{}
    setLocalConnecting(false)
    setMobileBusy(false)
    setStatusMessage('Connection cancelled.')
  },[])

  const connectMobile=useCallback((name:WalletName)=>{
    const gen=++generationRef.current
    clearTimeout(timerRef.current)
    setMobileBusy(true)
    setStatusMessage('Opening '+name+'…')
    timerRef.current=setTimeout(()=>{
      if(gen===generationRef.current){
        generationRef.current++
        try{cancelReturn()}catch{}
        setMobileBusy(false)
        setStatusMessage('Connection timed out. Open Connect Wallet to retry.')
      }
    },120_000)
    try{
      const url=connectUrl(name)
      location.assign(url)
    }catch(error){
      if(gen===generationRef.current){
        clearTimeout(timerRef.current)
        setMobileBusy(false)
        setStatusMessage(formatWalletError(error))
      }
    }
  },[])

  const selectAndConnect=useCallback(async(adapterName:Adapter['name'])=>{
    const gen=++generationRef.current
    clearTimeout(timerRef.current)
    setLocalConnecting(true)
    setStatusMessage('Connecting to '+adapterName+'…')
    timerRef.current=setTimeout(()=>{
      if(gen===generationRef.current){
        generationRef.current++
        setLocalConnecting(false)
        setStatusMessage('Connection timed out. Open Connect Wallet to retry.')
      }
    },60_000)
    try{
      const target=solana.wallets.find(w=>w.adapter.name===adapterName)
      solana.select(adapterName)
      if(target){
        await target.adapter.connect()
      }
      if(gen===generationRef.current){
        clearTimeout(timerRef.current)
        setLocalConnecting(false)
        setStatusMessage('')
      }
    }catch(error){
      if(gen===generationRef.current){
        clearTimeout(timerRef.current)
        setLocalConnecting(false)
        setStatusMessage(formatWalletError(error))
      }
    }
  },[solana])

  const disconnect=useCallback(async()=>{
    generationRef.current++
    clearTimeout(timerRef.current)
    setLocalConnecting(false)
    setMobileBusy(false)
    clearMobileSession()
    setMobileSession(null)
    setStatusMessage('Disconnected from EventShield.')
    try{
      if(solana.connected||solana.wallet){
        await solana.disconnect()
      }
    }catch{
      setStatusMessage('Disconnected locally. Check the wallet app to revoke site access.')
    }
  },[solana])

  const value=useMemo<EventShieldWalletContextValue>(()=>({
    address,
    walletName,
    transport,
    capability,
    capabilityLabel,
    connected:Boolean(address),
    connecting:solana.connecting||localConnecting||mobileBusy,
    isMobile,
    statusMessage,
    setStatusMessage,
    executionWallet,
    mobileSession,
    connectMobile,
    selectAndConnect,
    disconnect,
    cancelConnect,
  }),[
    address,walletName,transport,capability,capabilityLabel,
    solana.connecting,localConnecting,mobileBusy,isMobile,
    statusMessage,executionWallet,mobileSession,connectMobile,
    selectAndConnect,disconnect,cancelConnect,
  ])

  return <EventShieldWalletContext.Provider value={value}>{children}</EventShieldWalletContext.Provider>
}

export function EventShieldWalletProvider({children}:{children:ReactNode}){
  const wallets=useMemo(()=>[new SolflareWalletAdapter()],[])
  const [adapterError,setAdapterError]=useState('')
  const clearAdapterError=useCallback(()=>setAdapterError(''),[])
  const onError=useCallback((error:WalletError)=>{
    setAdapterError(formatWalletError(error))
  },[])

  return (
    <SolanaWalletProvider wallets={wallets} autoConnect onError={onError}>
      <WalletModalProvider>
        <EventShieldWalletBridge adapterError={adapterError} clearAdapterError={clearAdapterError}>
          {children}
        </EventShieldWalletBridge>
      </WalletModalProvider>
    </SolanaWalletProvider>
  )
}

export function useEventShieldWallet(){
  const ctx=useContext(EventShieldWalletContext)
  if(!ctx)throw Error('useEventShieldWallet must be used inside EventShieldWalletProvider')
  return ctx
}
