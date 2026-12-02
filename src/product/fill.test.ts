import {expect,it} from 'vitest'
import {verifiedFill} from './fill'
const id={owner:'owner',position:'pos',order:'order',market:'market',isYes:true}
const held={ownerPubkey:id.owner,pubkey:id.position,marketId:id.market,isYes:true,contractsMicro:'3000000',openOrders:'0'}
const row={ownerPubkey:id.owner,marketId:id.market,orderPubkey:id.order,positionPubkey:id.position,isYes:true,isBuy:true,eventType:'order_filled',filledContractsMicro:'2000000',totalCostUsd:'900000',feeUsd:'10000'}
const history={data:[row],pagination:{hasNext:false}}
it('requires account, side, order, terminal status and non-duplicated costs',()=>{
 expect(verifiedFill(id,'filled',history,held)?.contractsMicro).toBe('2000000')
 for(const s of ['created','partiallyfilled','confirmed','failed'])expect(verifiedFill(id,s,history,held)).toBeNull()
 expect(verifiedFill({...id,owner:'other'},'filled',history,held)).toBeNull()
 expect(verifiedFill(id,'filled',{...history,data:[row,row]},held)).toBeNull()
 expect(verifiedFill(id,'filled',{...history,pagination:{hasNext:true}},held)).toBeNull()
})
