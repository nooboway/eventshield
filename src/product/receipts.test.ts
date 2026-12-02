import {expect,it} from 'vitest'
import {recoveryStore} from './receipts'
it('reopens the original scoped receipt and rejects duplicate intent creation',()=>{
 const map=new Map<string,string>()
 const storage:Storage={get length(){return map.size},clear:()=>map.clear(),removeItem:k=>{map.delete(k)},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)}}
 const i={owner:'wallet',market:'market',order:'order',messageId:'fixture',submission:'rpc' as const,validUntil:0,wire:new Uint8Array()}
 const s=recoveryStore(storage);s.persist(i,'intent');s.persist(i,'unknown',new Uint8Array([123]))
 const reopened=recoveryStore(storage)
 expect(reopened.list('wallet')[0]).toMatchObject({state:'unknown',signatureHex:'7b'})
 expect(reopened.list('other')).toEqual([])
 expect(()=>reopened.persist(i,'intent')).toThrow('reconciliation')
})
