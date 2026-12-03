import {randomBytes} from 'node:crypto'
import {afterEach,expect,it,vi} from 'vitest'
import {seal,unseal,type Approval} from './envelope'
const a=():Approval=>({owner:'fixture',digest:'test',expires:Date.now()+5000,lastValidHeight:20,network:'solana:mainnet',venue:'jupiter',intent:'buy',order:'fixture',effects:{usdc:'5000000'},source:'jupiter',context:{opaque:true}})
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers()})
it('authenticates the entire approval independently on a fresh instance',async()=>{
 vi.stubEnv('EVENTSHIELD_APPROVAL_SECRET',randomBytes(32).toString('base64'))
 const approved=a(),token=seal(approved)!
 vi.resetModules()
 const fresh=await import('./envelope')
 expect(fresh.unseal(token)).toEqual(approved)
 expect(fresh.unseal((token[0]==='A'?'B':'A')+token.slice(1))).toBeNull()
 vi.useFakeTimers();vi.setSystemTime(approved.expires);expect(unseal(token)).toBeNull()
})
it('fails closed for missing, short, repeated and malformed secrets',()=>{
 for(const key of ['', 'short',Buffer.alloc(32,65).toString('base64'),'x'.repeat(44)]){
   vi.stubEnv('EVENTSHIELD_APPROVAL_SECRET',key)
   expect(seal(a())).toBeNull()
 }
})
