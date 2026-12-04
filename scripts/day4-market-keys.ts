import {PublicKey} from '@solana/web3.js'
import {request} from '../src/venues/jupiter'
import {readRpc} from '../src/rpc/read'
import {positionFields,prediction} from '../src/transactions/order-identity'
async function main(){
 const trades=await request<{data:{ownerPubkey:string}[]}>('/trades')
 const events=new Set<string>()
 for(const owner of new Set(trades.data.map(t=>t.ownerPubkey))){
  const rows=await request<{data:{pubkey:string;marketId:string;marketIdHash:string;eventId:string;isYes:boolean}[]}>('/positions?ownerPubkey='+owner)
  for(const p of rows.data){
   if(events.has(p.eventId)||!p.marketId.startsWith('POLY-'))continue
   const account=await readRpc(c=>c.getAccountInfoAndContext(new PublicKey(p.pubkey),'finalized'))
   if(account.value?.owner.toBase58()!==prediction)continue
   const state=positionFields(account.value.data.toString('base64'))
   if(state.owner!==owner||state.side!==Number(p.isYes)||state.market!==p.marketIdHash)throw Error('Indexed position differs from chain')
   events.add(p.eventId)
   console.log(JSON.stringify({id:p.marketId,key:state.market,event:p.eventId,position:p.pubkey,slot:account.context.slot}))
   if(events.size===2)return
  }
 }
 throw Error('Missing independent samples')
}
main().catch(()=>{console.error('Independent examples unavailable');process.exitCode=1})
