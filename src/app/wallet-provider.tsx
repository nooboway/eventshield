'use client'
import {createContext,useCallback,useContext,useEffect,useMemo,useReducer,useRef,useState,type ReactNode} from 'react'
import {WalletError,WalletReadyState,type Adapter} from '@solana/wallet-adapter-base'
import {WalletProvider as SolanaWalletProvider,useWallet} from '@solana/wallet-adapter-react'
import {SolflareWalletAdapter} from '@solana/wallet-adapter-solflare'
import type {Wallet as StandardWallet} from '@wallet-standard/base'
import {
  INITIAL_WALLET_STATE,
  walletReducer,
  type WalletErrorCode,
  type WalletMachineState,
  type WalletTransport,
} from '../wallet/machine'
import {adapterCapability,adapterToExecutionWallet,type WalletCapability} from './wallet-adapter-bridge'
import {createExecutionPorts,finalizeCrossAppSigning,finalizeRelayedCrossAppSigning} from './wallet-execution'
import type {WalletName} from './wallet-link'
import {
  WalletReturnError,
  cancelReturn,
  cancelSignReturn,
  claimRelayedConnect,
  clearMobileSession,
  commitPreparedConnect,
  consumeReturn,
  createPreparedConnect,
  getPendingConnect,
  getPendingSign,
  loadMobileSession,
  registerPreparedConnect,
  type MobileSession,
  type PreparedMobileConnect,
} from './wallet-return'

export interface EventShieldWalletContextValue {
  machine:WalletMachineState
  mounted:boolean
  address:string
  walletName:string
  walletIcon:string
  transport:WalletTransport|null
  capability:WalletCapability
  capabilityLabel:string
  connected:boolean
  connecting:boolean
  isMobile:boolean
  relayAvailable:boolean
  notice:string
  clearNotice:()=>void
  setNotice:(message:string)=>void
  executionWallet:StandardWallet|null
  mobileSession:MobileSession|null
  pendingSignActive:boolean
  preparedConnects:Partial<Record<WalletName,PreparedMobileConnect>>
  openPicker:()=>void
  closePicker:()=>void
  commitMobileConnect:(name:WalletName)=>void
  selectAndConnect:(adapterName:Adapter['name'])=>void
  disconnect:()=>Promise<void>
  cancelConnect:()=>void
  cancelPendingSign:()=>void
}

const EventShieldWalletContext=createContext<EventShieldWalletContextValue|null>(null)

function detectMobile(){
  if(typeof navigator==='undefined')return false
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
}

function classifyError(error:unknown):{code:WalletErrorCode;message:string;recoverable:boolean}{
  if(error instanceof WalletReturnError){
    return {
      code:error.code==='invalid_response'?'unknown':error.code,
      message:error.message,
      recoverable:error.code==='cross_browser_context'||error.code==='expired',
    }
  }
  if(error instanceof Error){
    const msg=error.message.trim()
    if(/reject|cancel|denied|declined|user closed/i.test(msg)){
      return {code:'cancelled',message:'Wallet request cancelled or declined.',recoverable:false}
    }
    if(/not ready/i.test(msg)){
      return {code:'not_ready',message:'Wallet extension is not available in this browser.',recoverable:false}
    }
    if(msg)return {code:'unknown',message:msg,recoverable:false}
  }
  return {code:'unknown',message:'Wallet connection failed. Try again.',recoverable:false}
}

function EventShieldWalletBridge({
  children,
  adapterError,
  clearAdapterError,
  solflareIcon,
}:{
  children:ReactNode
  adapterError:unknown
  clearAdapterError:()=>void
  solflareIcon:string
}){
  const solana=useWallet()
  const [machine,dispatch]=useReducer(walletReducer,INITIAL_WALLET_STATE)
  const [mounted,setMounted]=useState(false)
  const [isMobile,setIsMobile]=useState(false)
  const [relayAvailable,setRelayAvailable]=useState(false)
  const [mobileSession,setMobileSession]=useState<MobileSession|null>(null)
  const [notice,setNotice]=useState('')
  const [pendingSignActive,setPendingSignActive]=useState(false)
  const [preparedConnects,setPreparedConnects]=useState<Partial<Record<WalletName,PreparedMobileConnect>>>({})
  const preparedRef=useRef<Partial<Record<WalletName,PreparedMobileConnect>>>({})

  const timerRef=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const generationRef=useRef(0)
  const cancelledGenRef=useRef(0)
  const pendingAdapterRef=useRef<{name:Adapter['name'];gen:number}|null>(null)
  const prevAddressRef=useRef('')

  // Mount-only environment detection (prevents SSR hydration mismatches)
  useEffect(()=>{
    setMounted(true)
    setIsMobile(detectMobile())
    setPendingSignActive(Boolean(getPendingSign()))
    fetch('/api/wallet-relay',{cache:'no-store'})
      .then(r=>r.ok?r.json():null)
      .then(d=>{if(d&&typeof d.configured==='boolean')setRelayAvailable(d.configured)})
      .catch(()=>{})
  },[])

  // Handle Wallet Adapter errors cleanly
  useEffect(()=>{
    if(!adapterError)return
    clearTimeout(timerRef.current)
    pendingAdapterRef.current=null
    const info=classifyError(adapterError)
    dispatch({type:'FAIL',code:info.code,message:info.message,recoverableViaInAppBrowser:info.recoverable})
    clearAdapterError()
  },[adapterError,clearAdapterError])

  // Restore mobile session and consume direct URL callbacks on mount
  useEffect(()=>{
    // Dedicated /wallet-callback route owns callback parsing and relay deposit exclusively
    if(typeof location!=='undefined'&&location.pathname==='/wallet-callback')return
    let active=true
    let restored:MobileSession|null=null
    try{
      const returned=consumeReturn()
      if(returned){
        restored=returned
        setMobileSession(returned)
        dispatch({
          type:'CONNECTED',
          walletName:returned.name,
          address:returned.address,
          transport:'mobile-deeplink',
          capability:'sign-transaction',
        })
        setNotice(returned.name+' connected.')
      }else{
        restored=loadMobileSession()
        if(restored){
          setMobileSession(restored)
          dispatch({
            type:'CONNECTED',
            walletName:restored.name,
            address:restored.address,
            transport:'mobile-deeplink',
            capability:'sign-transaction',
          })
        }else{
          const pendingConnect=getPendingConnect()
          if(pendingConnect&&pendingConnect.relayed){
            dispatch({
              type:'START_CONNECT',
              walletName:pendingConnect.name,
              transport:'mobile-deeplink',
              relayed:true,
            })
          }
        }
      }
    }catch(error){
      const info=classifyError(error)
      dispatch({type:'FAIL',code:info.code,message:info.message,recoverableViaInAppBrowser:info.recoverable})
    }

    const sessionForSign=restored
    void finalizeCrossAppSigning(sessionForSign,approval=>createExecutionPorts(
      approval,
      ()=>Boolean(sessionForSign&&sessionForSign.address===approval.owner)
    )).then(result=>{
      if(active&&result){
        setPendingSignActive(false)
        setNotice('Signed transaction submitted. Check chain and keeper status in Activity.')
      }
    }).catch(error=>{
      if(active){
        setPendingSignActive(Boolean(getPendingSign()))
        const info=classifyError(error)
        setNotice(info.message)
      }
    })

    return ()=>{active=false;clearTimeout(timerRef.current)}
  },[])

  // Claim relayed connect / sign callbacks when user returns to originating browser (e.g. Safari)
  useEffect(()=>{
    if(!mounted)return
    let inFlight=false
    const checkRelay=async()=>{
      if(inFlight||document.visibilityState!=='visible')return
      const pendingConnect=getPendingConnect()
      const pendingSign=getPendingSign()
      setPendingSignActive(Boolean(pendingSign))
      if(!pendingConnect?.relayed&&!pendingSign?.relayed)return
      inFlight=true
      try{
        if(pendingConnect?.relayed){
          const res=await claimRelayedConnect()
          if(res.status==='connected'){
            clearTimeout(timerRef.current)
            setMobileSession(res.session)
            dispatch({
              type:'CONNECTED',
              walletName:res.session.name,
              address:res.session.address,
              transport:'mobile-deeplink',
              capability:'sign-transaction',
            })
            setNotice(res.session.name+' connected via encrypted return.')
          }
        }
        if(pendingSign?.relayed){
          const session=loadMobileSession()
          const signRes=await finalizeRelayedCrossAppSigning(session,approval=>createExecutionPorts(
            approval,
            ()=>Boolean(session&&session.address===approval.owner)
          ))
          if(signRes.status==='submitted'){
            setPendingSignActive(false)
            setNotice('Signed transaction submitted. Check chain and keeper status in Activity.')
          }else if(signRes.status==='cancelled'){
            setPendingSignActive(false)
            setNotice('Transaction signing cancelled in wallet. You can safely retry.')
          }
        }
      }catch(error){
        setPendingSignActive(Boolean(getPendingSign()))
        const info=classifyError(error)
        if(pendingConnect?.relayed){
          dispatch({type:'FAIL',code:info.code,message:info.message,recoverableViaInAppBrowser:info.recoverable})
        }else{
          setNotice(info.message)
        }
      }finally{
        inFlight=false
      }
    }

    const onReturn=()=>{void checkRelay()}
    document.addEventListener('visibilitychange',onReturn)
    window.addEventListener('focus',onReturn)
    const interval=setInterval(()=>{void checkRelay()},2500)
    void checkRelay()

    return ()=>{
      document.removeEventListener('visibilitychange',onReturn)
      window.removeEventListener('focus',onReturn)
      clearInterval(interval)
    }
  },[mounted])

  // Proper Wallet Adapter connect lifecycle: once selected adapter matches pendingAdapterRef, invoke solana.connect()
  useEffect(()=>{
    const pending=pendingAdapterRef.current
    if(!pending||!solana.wallet||solana.wallet.adapter.name!==pending.name)return
    if(solana.connecting||solana.connected)return
    pendingAdapterRef.current=null
    const {gen}=pending
    void solana.connect().catch(error=>{
      if(gen!==generationRef.current)return
      clearTimeout(timerRef.current)
      const info=classifyError(error)
      dispatch({type:'FAIL',code:info.code,message:info.message,recoverableViaInAppBrowser:false})
    })
  },[solana])

  const adapterAddress=solana.connected&&solana.publicKey?solana.publicKey.toBase58():''
  const adapter=solana.wallet?.adapter??null

  const machineTransport=machine.phase==='connected'?machine.transport:null
  // Synchronize Wallet Adapter connection / account switch / disconnect into the state machine
  useEffect(()=>{
    if(adapterAddress&&adapter){
      // If user explicitly cancelled or timed out before a late adapter connect resolved, disconnect it cleanly
      if(cancelledGenRef.current&&cancelledGenRef.current===generationRef.current){
        void solana.disconnect().catch(()=>{})
        return
      }
      clearTimeout(timerRef.current)
      if(mobileSession){
        clearMobileSession()
        setMobileSession(null)
      }
      const cap=adapterCapability(adapter,solana.publicKey)
      dispatch({
        type:'CONNECTED',
        walletName:adapter.name,
        address:adapterAddress,
        transport:'wallet-adapter',
        capability:cap,
      })
    }else if(!adapterAddress&&machine.phase==='connected'&&machineTransport==='wallet-adapter'){
      dispatch({type:'DISCONNECT'})
    }

    const activeAddr=adapterAddress||mobileSession?.address||''
    if(prevAddressRef.current&&prevAddressRef.current!==activeAddr){
      cancelSignReturn()
      setPendingSignActive(false)
    }
    prevAddressRef.current=activeAddr
  },[adapterAddress,adapter,solana,mobileSession,machine.phase,machineTransport])

  const connected=machine.phase==='connected'
  const connecting=machine.phase==='connecting'||solana.connecting
  const address=machine.phase==='connected'?machine.address:''
  const walletName=machine.phase==='connected'?machine.walletName:''
  const transport=machine.phase==='connected'?machine.transport:null
  const capability:WalletCapability=machine.phase==='connected'?machine.capability:'none'

  const executionWallet=useMemo(
    ()=>transport==='wallet-adapter'?adapterToExecutionWallet(adapter,solana.publicKey):null,
    [transport,adapter,solana.publicKey]
  )

  const walletIcon=useMemo(()=>{
    if(transport==='wallet-adapter'&&adapter?.icon)return adapter.icon
    if(walletName==='Solflare')return solflareIcon
    return ''
  },[transport,adapter,walletName,solflareIcon])

  const capabilityLabel=useMemo(()=>{
    if(transport==='wallet-adapter'){
      return capability==='sign-transaction'?'Ready to sign':'Read-only (no v0 signTransaction)'
    }
    if(transport==='mobile-deeplink'){
      return 'Cross-app signing'
    }
    return ''
  },[transport,capability])

  const prepareMobileLinks=useCallback(()=>{
    if(typeof location==='undefined')return
    const next:Partial<Record<WalletName,PreparedMobileConnect>>={
      Phantom:createPreparedConnect('Phantom'),
      Solflare:createPreparedConnect('Solflare'),
    }
    preparedRef.current=next
    setPreparedConnects(next)
    for(const name of ['Phantom','Solflare'] as const){
      const entry=next[name]!
      void registerPreparedConnect(entry).then(updated=>{
        if(preparedRef.current[name]?.pending.state===updated.pending.state){
          preparedRef.current={...preparedRef.current,[name]:updated}
          setPreparedConnects(prev=>prev[name]?.pending.state===updated.pending.state?{...prev,[name]:updated}:prev)
        }
      })
    }
  },[])

  const openPicker=useCallback(()=>{
    setNotice('')
    if(isMobile)prepareMobileLinks()
    dispatch({type:'OPEN_PICKER'})
  },[isMobile,prepareMobileLinks])

  const closePicker=useCallback(()=>{
    dispatch({type:'CLOSE_PICKER'})
  },[])

  const cancelConnect=useCallback(()=>{
    const nextGen=++generationRef.current
    cancelledGenRef.current=nextGen
    pendingAdapterRef.current=null
    clearTimeout(timerRef.current)
    try{cancelReturn()}catch{}
    dispatch({type:'CANCEL_CONNECT'})
    setNotice('Connection cancelled.')
  },[])

  const cancelPendingSign=useCallback(()=>{
    cancelSignReturn()
    setPendingSignActive(false)
    setNotice('Pending signing request cleared. Check Activity before retrying if you already approved in your wallet.')
  },[])

  // Synchronous handler for native <a href="https://.../ul/v1/connect?..."> tap on iOS/mobile:
  // Preserves the synchronous user gesture so iOS Universal Link handoff launches the installed wallet app directly.
  const commitMobileConnect=useCallback((name:WalletName)=>{
    const gen=++generationRef.current
    cancelledGenRef.current=0
    clearTimeout(timerRef.current)
    setNotice('')
    const entry=preparedRef.current[name]??createPreparedConnect(name)
    const committed=commitPreparedConnect(entry)
    dispatch({type:'START_CONNECT',walletName:name,transport:'mobile-deeplink',relayed:committed.relayed||relayAvailable})
    timerRef.current=setTimeout(()=>{
      if(gen===generationRef.current){
        cancelledGenRef.current=++generationRef.current
        try{cancelReturn()}catch{}
        dispatch({
          type:'FAIL',
          code:'timeout',
          message:'Connection timed out. Open Connect Wallet to retry, or open EventShield inside '+name+'.',
          recoverableViaInAppBrowser:true,
        })
      }
    },120_000)
  },[relayAvailable])

  const selectAndConnect=useCallback((adapterName:Adapter['name'])=>{
    const gen=++generationRef.current
    cancelledGenRef.current=0
    clearTimeout(timerRef.current)
    setNotice('')
    dispatch({type:'START_CONNECT',walletName:adapterName,transport:'wallet-adapter',relayed:false})
    timerRef.current=setTimeout(()=>{
      if(gen===generationRef.current){
        cancelledGenRef.current=++generationRef.current
        pendingAdapterRef.current=null
        dispatch({
          type:'FAIL',
          code:'timeout',
          message:'Connection timed out. Open Connect Wallet to retry.',
          recoverableViaInAppBrowser:false,
        })
      }
    },45_000)

    pendingAdapterRef.current={name:adapterName,gen}
    if(solana.wallet?.adapter.name===adapterName){
      // Already selected -> trigger connect directly
      pendingAdapterRef.current=null
      void solana.connect().catch(error=>{
        if(gen!==generationRef.current)return
        clearTimeout(timerRef.current)
        const info=classifyError(error)
        dispatch({type:'FAIL',code:info.code,message:info.message,recoverableViaInAppBrowser:false})
      })
    }else{
      solana.select(adapterName)
    }
  },[solana])

  const disconnect=useCallback(async()=>{
    generationRef.current++
    cancelledGenRef.current=0
    pendingAdapterRef.current=null
    clearTimeout(timerRef.current)
    const wasMobile=transport==='mobile-deeplink'
    clearMobileSession()
    setMobileSession(null)
    setPendingSignActive(false)
    dispatch({type:'DISCONNECT'})
    setNotice(wasMobile
      ?'Disconnected from EventShield. You can also revoke site permissions in your wallet app.'
      :'Disconnected from EventShield.'
    )
    try{
      if(solana.connected||solana.wallet){
        await solana.disconnect()
      }
    }catch{
      setNotice('Disconnected locally. Check the wallet app to revoke site access.')
    }
  },[solana,transport])

  const clearNotice=useCallback(()=>{
    setNotice('')
    if(machine.phase==='error')dispatch({type:'CLEAR_ERROR'})
  },[machine.phase])

  const value=useMemo<EventShieldWalletContextValue>(()=>({
    machine,
    mounted,
    address,
    walletName,
    walletIcon,
    transport,
    capability,
    capabilityLabel,
    connected,
    connecting,
    isMobile,
    relayAvailable,
    notice,
    clearNotice,
    setNotice,
    executionWallet,
    mobileSession,
    pendingSignActive,
    preparedConnects,
    openPicker,
    closePicker,
    commitMobileConnect,
    selectAndConnect,
    disconnect,
    cancelConnect,
    cancelPendingSign,
  }),[
    machine,mounted,address,walletName,walletIcon,transport,capability,capabilityLabel,
    connected,connecting,isMobile,relayAvailable,notice,clearNotice,
    executionWallet,mobileSession,pendingSignActive,preparedConnects,openPicker,closePicker,
    commitMobileConnect,selectAndConnect,disconnect,cancelConnect,cancelPendingSign,
  ])

  return <EventShieldWalletContext.Provider value={value}>{children}</EventShieldWalletContext.Provider>
}

export function EventShieldWalletProvider({children}:{children:ReactNode}){
  const solflare=useMemo(()=>new SolflareWalletAdapter(),[])
  const wallets=useMemo<Adapter[]>(()=>[solflare],[solflare])
  const [adapterError,setAdapterError]=useState<unknown>(null)
  const clearAdapterError=useCallback(()=>setAdapterError(null),[])
  const onError=useCallback((error:WalletError)=>{setAdapterError(error)},[])

  // Auto-reconnect ONLY to installed wallets (never auto-redirect Loadable mobile adapters!)
  const autoConnect=useCallback(async(adapter:Adapter)=>adapter.readyState===WalletReadyState.Installed,[])

  return (
    <SolanaWalletProvider wallets={wallets} autoConnect={autoConnect} onError={onError}>
      <EventShieldWalletBridge
        adapterError={adapterError}
        clearAdapterError={clearAdapterError}
        solflareIcon={solflare.icon}
      >
        {children}
      </EventShieldWalletBridge>
    </SolanaWalletProvider>
  )
}

export function useEventShieldWallet(){
  const ctx=useContext(EventShieldWalletContext)
  if(!ctx)throw Error('useEventShieldWallet must be used inside EventShieldWalletProvider')
  return ctx
}
