'use client'
import {useState} from 'react'
import {authorizeIntent,type ClientApproval} from '../product/signing'
import {approvalToIntent,createExecutionPorts,initiateCrossAppSigning} from './wallet-execution'
import {useEventShieldWallet} from './wallet-provider'

export type {ClientApproval}

export function Authorize({approval}:{approval:ClientApproval}){
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const {
    address,
    connected,
    capability,
    transport,
    executionWallet,
    mobileSession,
  }=useEventShieldWallet()

  const walletMismatch=connected&&address!==approval.owner
  const readOnly=!connected||capability!=='sign-transaction'

  async function run(){
    if(busy)return
    if(!connected){setMessage('Connect a wallet to authorize.');return}
    if(walletMismatch){setMessage('Connected wallet does not match the approved transaction owner.');return}
    if(capability!=='sign-transaction'){
      setMessage('Read-only wallet connection cannot sign transactions. Reconnect with Phantom or Solflare.')
      return
    }
    setBusy(true)
    setMessage('')
    try{
      const intent=approvalToIntent(approval)
      const lockKey='eventshield:'+approval.owner+':'+(approval.leg??approval.messageId)

      if(transport==='wallet-adapter'&&executionWallet){
        const activeWallet=executionWallet
        const ports=createExecutionPorts(approval,()=>activeWallet.accounts[0]?.address===approval.owner)
        const execute=()=>authorizeIntent(activeWallet,intent,ports)
        if(navigator.locks)await navigator.locks.request(lockKey,execute)
        else await execute()
        setMessage('Signature recorded. Check chain and keeper status in Activity.')
        return
      }

      if(transport==='mobile-deeplink'&&mobileSession){
        const activeSession=mobileSession
        const ports=createExecutionPorts(approval,()=>activeSession.address===approval.owner)
        const execute=async()=>{
          const {url}=await initiateCrossAppSigning(activeSession,approval,ports)
          setMessage('Opening '+activeSession.name+' to sign reviewed transaction…')
          location.assign(url)
        }
        if(navigator.locks)await navigator.locks.request(lockKey,execute)
        else await execute()
        return
      }

      setMessage('No compatible signing transport available.')
    }catch(e){
      setMessage(e instanceof Error?e.message:'Authorization unavailable')
    }finally{
      setBusy(false)
    }
  }

  const disabled=busy||readOnly||walletMismatch
  const helper=
    !connected?'Connect a wallet to authorize.'
    :walletMismatch?'Switch back to '+approval.owner.slice(0,4)+'…'+approval.owner.slice(-4)+' to authorize.'
    :readOnly?'Read-only connection cannot sign transactions.'
    :message

  return (
    <div>
      <button type="button" disabled={disabled} onClick={run}>
        {transport==='mobile-deeplink'?'Sign reviewed transaction in '+mobileSession?.name:'Authorize reviewed transaction'}
      </button>
      {helper&&<p role="status">{helper}</p>}
    </div>
  )
}
