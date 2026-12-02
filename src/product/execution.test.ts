import {expect,it,vi} from 'vitest'
import {ExecutionSession,type Context,type ExecutionPorts} from './execution'
function fixture(){
 const context:Context={owner:'fixture',network:'mainnet',positionVersion:'1',workflow:'open'}
 const quote={...context,validUntil:Date.now()+10000,eligible:true,funded:true,wire:'fixture'}
 const io:ExecutionPorts={context:()=>context,quote:vi.fn(async()=>quote),authorize:vi.fn(async()=>({signed:new Uint8Array(),receipt:{signature:'synthetic',order:'order'}})),persist:vi.fn(),broadcast:vi.fn(),confirmation:async()=>'confirmed',fills:async()=>({status:'partial',contracts:10n,cost:5n,fees:1n}),verifyPerp:async()=>true}
 return {session:new ExecutionSession(io),io,quote,context}
}
it('blocks concurrent clicks, waits for terminal fill, requires a separate second-leg authorization',async()=>{
 const {session,io}=fixture();const first=session.startLeg();await expect(session.startLeg()).rejects.toThrow();await first
 expect(session.state).toBe('partial');await expect(session.startLeg()).rejects.toThrow()
 io.fills=async()=>({status:'terminal',contracts:10n,cost:5n,fees:1n});await session.reconcile()
 expect(session.state).toBe('hedge reconciled');io.authorize=async()=>{throw Error('Declined')}
 await expect(session.startLeg()).rejects.toThrow();expect(session.state).toBe('standalone hedge')
 expect(io.quote).toHaveBeenLastCalledWith('perp',{status:'terminal',contracts:10n,cost:5n,fees:1n});expect(io.broadcast).toHaveBeenCalledTimes(1)
})
it('invalidates stale quotes and authorization after account switch',async()=>{
 for(const change of ['stale','switched']){
 const {session,io,quote,context}=fixture()
 if(change==='stale')quote.validUntil=0
 else io.authorize=async()=>{context.owner='other';return {signed:new Uint8Array(),receipt:{signature:'test',order:'fixture'}}}
 await expect(session.startLeg()).rejects.toThrow();expect(io.broadcast).not.toHaveBeenCalled()
 }
})
it('retains original signature across ambiguous submission; never retries automatically',async()=>{
 const {session,io}=fixture();io.broadcast=vi.fn(async()=>{throw Error('timeout')})
 await expect(session.startLeg()).rejects.toThrow();expect(session.state).toBe('unknown')
 expect(io.persist).toHaveBeenCalledOnce();await session.reconcile();expect(session.state).toBe('partial')
 expect(io.broadcast).toHaveBeenCalledOnce()
})
