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

it('allows retrying after explicit abandoned state but forbids abandoning signed receipts',()=>{
  const map=new Map<string,string>()
  const storage={
    get length(){return map.size},
    clear:()=>map.clear(),
    getItem:(k:string)=>map.get(k)??null,
    key:(i:number)=>Array.from(map.keys())[i]??null,
    removeItem:(k:string)=>map.delete(k),
    setItem:(k:string,v:string)=>map.set(k,v),
  } as Storage
  const store=recoveryStore(storage)
  const intent={
    leg:'open-1',
    owner:'owner-test',
    market:'POLY-1',
    order:'order-1',
    wire:new Uint8Array(),
    validUntil:Date.now()+60_000,
    submission:'venue' as const,
    messageId:'msg-1',
  }
  store.persist(intent,'intent')
  store.persist(intent,'abandoned')
  expect(store.list('owner-test')[0].state).toBe('abandoned')
  // Retry on the same leg & messageId is allowed after explicit abandonment
  store.persist(intent,'intent')
  store.persist(intent,'signed',new Uint8Array(64).fill(3))
  // Signed receipts can never be abandoned
  expect(()=>store.persist(intent,'abandoned')).toThrow('Cannot abandon')
})
