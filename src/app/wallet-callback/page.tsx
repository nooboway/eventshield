'use client'
import {useEffect,useState} from 'react'
import {walletBrowserUrl} from '../wallet-link'
import {
  WalletReturnError,
  consumeReturn,
  getPendingConnect,
  getPendingSign,
  loadMobileSession,
} from '../wallet-return'
import {createExecutionPorts,finalizeCrossAppSigning} from '../wallet-execution'

type CallbackView =
  | {state:'processing'}
  | {state:'relayed';title:string;detail:string}
  | {state:'error';title:string;detail:string}

export default function WalletCallbackPage(){
  const [view,setView]=useState<CallbackView>({state:'processing'})

  useEffect(()=>{
    let alive=true
    const run=async()=>{
      const url=new URL(location.href)
      const connectRid=url.searchParams.get('wallet_return')
      const signRid=url.searchParams.get('wallet_sign')
      const walletParam=url.searchParams.get('wallet')
      const errorCode=url.searchParams.get('errorCode')
      const errorMessage=url.searchParams.get('errorMessage')
      const nonce=url.searchParams.get('nonce')
      const data=url.searchParams.get('data')
      const walletPubKey=
        url.searchParams.get('phantom_encryption_public_key')??
        url.searchParams.get('solflare_encryption_public_key')

      // Case 1: Same browser initiated this request -> complete directly and return to /
      if(connectRid&&getPendingConnect()?.state===connectRid){
        try{
          const pendingHash=getPendingConnect()?.hash??''
          consumeReturn()
          location.replace('/'+( /^#[a-z]+$/.test(pendingHash)?pendingHash:'' ))
          return
        }catch(err){
          if(alive)setView({
            state:'error',
            title:'Could not complete wallet connection',
            detail:err instanceof Error?err.message:'Return to EventShield and try again.',
          })
          return
        }
      }

      if(signRid&&getPendingSign()?.state===signRid){
        try{
          const session=loadMobileSession()
          await finalizeCrossAppSigning(session,approval=>createExecutionPorts(
            approval,
            ()=>Boolean(session&&session.address===approval.owner)
          ))
          location.replace('/#activity')
          return
        }catch(err){
          if(alive)setView({
            state:'error',
            title:err instanceof WalletReturnError&&err.code==='cancelled'
              ?'Transaction signing cancelled'
              :'Could not complete transaction signing',
            detail:err instanceof Error?err.message:'No transaction was submitted. Check Activity before retrying.',
          })
          return
        }
      }

      // Immediately strip encrypted params from address bar
      history.replaceState(null,'','/wallet-callback')

      const rid=connectRid??signRid
      if(!rid){
        if(alive)setView({
          state:'error',
          title:'No wallet response found',
          detail:'Open EventShield and start your wallet connection again.',
        })
        return
      }

      // Case 2: Different browser (e.g., iOS opened default browser when Safari started the request)
      // Deposit still-encrypted payload into short-lived relay so the originating browser can claim & decrypt it.
      try{
        const res=await fetch('/api/wallet-relay',{
          method:'POST',
          headers:{'content-type':'application/json'},
          body:JSON.stringify({
            action:'deposit',
            requestId:rid,
            walletEncryptionPublicKey:walletPubKey??undefined,
            nonce:nonce??undefined,
            data:data??undefined,
            errorCode:errorCode??undefined,
            errorMessage:errorMessage??undefined,
          }),
          cache:'no-store',
        })
        if(res.ok){
          const body=await res.json() as {kind:'connect'|'sign';wallet:string}
          if(!alive)return
          if(errorCode){
            setView({
              state:'relayed',
              title:'Request cancelled. Return to the browser where you started.',
              detail:'Your cancellation was delivered to the initiating browser. No transaction was submitted. You can close this tab.',
            })
          }else if(body.kind==='sign'){
            setView({
              state:'relayed',
              title:'Signed response received. Return to the browser where you started to finish verification.',
              detail:'The encrypted response was delivered to the initiating browser. This browser does not hold your session or decryption keys. You can close this tab.',
            })
          }else{
            setView({
              state:'relayed',
              title:'Approval received. Return to the browser where you started to finish connecting.',
              detail:'The encrypted response from '+body.wallet+' was delivered to the initiating browser. This browser does not establish a wallet session. You can close this tab.',
            })
          }
          return
        }
        const errBody=await res.json().catch(()=>null) as {error?:string}|null
        if(!alive)return
        setView({
          state:'error',
          title:'Wallet opened in a different browser',
          detail:(errBody?.error??'Could not relay response to your original browser.')+' '+(
            signRid
              ?'No transaction was submitted. Return to your original browser or open EventShield inside Phantom or Solflare to check Activity.'
              :'iOS opens HTTPS wallet callbacks in your default browser. Open EventShield inside '+(walletParam||'Phantom or Solflare')+' or continue in this browser.'
          ),
        })
      }catch{
        if(alive)setView({
          state:'error',
          title:'Could not deliver wallet response',
          detail:'Return to your original browser or open EventShield inside Phantom or Solflare.',
        })
      }
    }
    void run()
    return ()=>{alive=false}
  },[])

  const originHref=typeof location!=='undefined'?location.origin+'/':'/'

  return (
    <main style={{maxWidth:520,margin:'48px auto',padding:'0 16px'}}>
      <section>
        {view.state==='processing'&&(
          <>
            <h2>Completing wallet response…</h2>
            <p>Verifying encrypted callback from your wallet.</p>
          </>
        )}
        {view.state==='relayed'&&(
          <>
            <h2>{view.title}</h2>
            <p>{view.detail}</p>
          </>
        )}
        {view.state==='error'&&(
          <>
            <h2>{view.title}</h2>
            <p>{view.detail}</p>
            <div className="wallet-list" style={{marginTop:14}}>
              <a className="wallet-option" href={walletBrowserUrl('Phantom',new URL(originHref,'https://eventshield-eta.vercel.app'))}>
                <span>Open in Phantom browser</span>
                <small>In-app ↗</small>
              </a>
              <a className="wallet-option" href={walletBrowserUrl('Solflare',new URL(originHref,'https://eventshield-eta.vercel.app'))}>
                <span>Open in Solflare browser</span>
                <small>In-app ↗</small>
              </a>
              <a className="wallet-option" href="/">
                <span>Return to EventShield</span>
                <small>Here</small>
              </a>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
