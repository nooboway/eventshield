import {expect,it} from 'vitest'
import {reconcileKeeperSale} from './keeper-sale'
const id={owner:'owner',order:'order',position:'position',market:'market',isYes:true}
const holding={ownerPubkey:id.owner,pubkey:id.position,marketId:id.market,isYes:true,contractsMicro:'0'}
const row={ownerPubkey:id.owner,orderPubkey:id.order,positionPubkey:id.position,marketId:id.market,isYes:true,isBuy:false,eventType:'order_filled',netProceedsUsd:'4850000'}
const history={data:[row],pagination:{hasNext:false}}
it('reports confirmed keeper phases independently from realized proceeds',()=>{
 for(const status of ['created','partiallyfilled','failed',null]){
   const result=reconcileKeeperSale(id,status,history,{...holding,contractsMicro:'1000000'})
   expect(result).toMatchObject({realizedProceedsMicro:null,remainingContractsMicro:'1000000',complete:false})
 }
 expect(reconcileKeeperSale(id,'filled',history,holding)).toMatchObject({realizedProceedsMicro:'4850000',complete:true})
 expect(reconcileKeeperSale(id,'filled',history,undefined).complete).toBe(false)
 expect(reconcileKeeperSale(id,'filled',{...history,data:[{...row,isBuy:true}]},holding).realizedProceedsMicro).toBeNull()
})
