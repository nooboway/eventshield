import {completeSignedIntent,verifyApprovedIntent,type ApprovedIntent,type ClientApproval,type SigningPorts} from '../product/signing'
import {recoveryStore} from '../product/receipts'
import {decodeSignature} from '../product/signature'
import {
  WalletReturnError,
  claimRelayedSign,
  consumeSignReturn,
  getPendingSign,
  prepareSignRedirect,
  type MobileSession,
} from './wallet-return'

export const RECEIPTS_UPDATED_EVENT='eventshield:receipts-updated'

export function decodeApprovalWire(wireBase64:string):Uint8Array{
  return Uint8Array.from(atob(wireBase64),c=>c.charCodeAt(0))
}

export function encodeWireBase64(bytes:Uint8Array):string{
  let binary=''
  for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i])
  return btoa(binary)
}

export function approvalToIntent(approval:ClientApproval):ApprovedIntent{
  return {...approval,wire:decodeApprovalWire(approval.wire)}
}

export function createExecutionPorts(
  approval:ClientApproval,
  isActiveWallet:()=>boolean,
  storage:Storage=localStorage,
  fetcher:typeof fetch=fetch
):SigningPorts{
  const store=recoveryStore(storage)
  return {
    authorized:async()=>{
      if(process.env.NEXT_PUBLIC_LIVE_EXECUTION_ENABLED!=='true'||!isActiveWallet())return false
      const r=await fetcher('/api/execution',{cache:'no-store',headers:{authorization:'Bearer '+approval.review}})
      return r.ok&&(await r.json()).authorizationAvailable===true
    },
    persist:(intent,state,signature)=>{
      store.persist(intent,state,signature)
      if(typeof window!=='undefined'){
        window.dispatchEvent(new Event(RECEIPTS_UPDATED_EVENT))
      }
    },
    submit:async(_,bytes)=>{
      const r=await fetcher('/api/execution',{
        method:'POST',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({review:approval.review,wire:encodeWireBase64(bytes)}),
      })
      if(!r.ok)throw Error('Submission outcome requires reconciliation')
      return decodeSignature((await r.json()).signature)
    },
  }
}

export async function initiateCrossAppSigning(
  session:MobileSession,
  approval:ClientApproval,
  ports:SigningPorts,
  fetcher:typeof fetch=fetch
){
  const intent=approvalToIntent(approval)
  await verifyApprovedIntent(intent)
  if(!await ports.authorized(intent)||Date.now()>=intent.validUntil){
    throw Error('Execution unavailable or expired')
  }
  if(session.address!==intent.owner){
    throw Error('Wallet account changed')
  }
  ports.persist(intent,'intent')
  return prepareSignRedirect(session,approval,intent.wire,fetcher)
}

export async function finalizeCrossAppSigning(
  activeSession:MobileSession|null,
  portsFactory:(approval:ClientApproval)=>SigningPorts
):Promise<{approval:ClientApproval;signature:Uint8Array}|null>{
  const pendingBefore=getPendingSign()
  let returned:{approval:ClientApproval;signedWire:Uint8Array}|null=null
  try{
    returned=consumeSignReturn(activeSession)
  }catch(error){
    if(error instanceof WalletReturnError&&error.code==='cancelled'&&pendingBefore){
      try{
        const ports=portsFactory(pendingBefore.approval)
        ports.persist(approvalToIntent(pendingBefore.approval),'abandoned')
      }catch{}
    }
    throw error
  }
  if(!returned)return null
  const intent=approvalToIntent(returned.approval)
  const ports=portsFactory(returned.approval)
  const signature=await completeSignedIntent(intent,returned.signedWire,ports,async()=>{
    if(!activeSession||activeSession.address!==intent.owner)throw Error('Wallet account changed')
  })
  return {approval:returned.approval,signature}
}

export async function finalizeRelayedCrossAppSigning(
  activeSession:MobileSession|null,
  portsFactory:(approval:ClientApproval)=>SigningPorts,
  fetcher:typeof fetch=fetch
):Promise<{status:'none'|'pending'}|{status:'submitted';approval:ClientApproval;signature:Uint8Array}|{status:'cancelled'}> {
  const claimed=await claimRelayedSign(activeSession,fetcher)
  if(claimed.status==='cancelled'){
    try{
      const ports=portsFactory(claimed.approval)
      ports.persist(approvalToIntent(claimed.approval),'abandoned')
    }catch{}
    return {status:'cancelled'}
  }
  if(claimed.status!=='ready')return {status:claimed.status}
  const intent=approvalToIntent(claimed.approval)
  const ports=portsFactory(claimed.approval)
  const signature=await completeSignedIntent(intent,claimed.signedWire,ports,async()=>{
    if(!activeSession||activeSession.address!==intent.owner)throw Error('Wallet account changed')
  })
  return {status:'submitted',approval:claimed.approval,signature}
}
