import type {ApprovedIntent,SigningPorts} from './signing'

export type RecoveryState='intent'|'signed'|'unknown'|'submitted'|'abandoned'

export type RecoveryRecord={
  leg?:string
  association?:ApprovedIntent['association']
  owner:string
  network:'solana:mainnet'
  market:string
  order:string
  messageId:string
  submission:'rpc'|'venue'
  state:RecoveryState
  signatureHex?:string
  updatedAt:number
}

const prefix=(owner:string)=>'eventshield:execution:v1:solana:mainnet:'+owner+':'

export function recoveryStore(storage:Storage){
  const persist:SigningPorts['persist']=(intent:ApprovedIntent,state,signature)=>{
    const key=prefix(intent.owner)+intent.messageId
    const existingRaw=storage.getItem(key)
    const existing=existingRaw?(JSON.parse(existingRaw) as RecoveryRecord):null
    if(state==='abandoned'&&existing&&existing.state!=='intent'&&existing.state!=='abandoned'){
      throw Error('Cannot abandon a signed or submitted receipt')
    }
    if(state==='intent'&&intent.leg&&list(intent.owner).some(r=>r.leg===intent.leg&&r.state!=='abandoned')){
      throw Error('Earlier strategy leg requires reconciliation')
    }
    if(state==='intent'&&existing&&existing.state!=='abandoned'){
      throw Error('Existing intent requires reconciliation')
    }
    const record:RecoveryRecord={
      owner:intent.owner,
      network:'solana:mainnet',
      market:intent.market,
      order:intent.order,
      leg:intent.leg,
      association:intent.association,
      submission:intent.submission,
      messageId:intent.messageId,
      state,
      updatedAt:Date.now(),
      signatureHex:signature&&Array.from(signature,b=>b.toString(16).padStart(2,'0')).join(''),
    }
    const json=JSON.stringify(record)
    storage.setItem(key,json)
    if(storage.getItem(key)!==json)throw Error('Execution receipt persistence failed')
  }
  function list(owner:string){
    const records:RecoveryRecord[]=[]
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i)
      if(!key?.startsWith(prefix(owner)))continue
      const r:RecoveryRecord=JSON.parse(storage.getItem(key)!)
      if(r.owner!==owner||r.network!=='solana:mainnet'||key!==prefix(owner)+r.messageId)throw Error('Receipt scope mismatch')
      records.push(r)
    }
    return records.sort((a,b)=>b.updatedAt-a.updatedAt)
  }
  return {persist,list}
}
