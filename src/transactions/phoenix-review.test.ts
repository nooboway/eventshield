import {expect,it} from 'vitest'
import {Keypair} from '@solana/web3.js'
import {compile} from './inspect'
import {verifyPhoenixOrder} from './phoenix-review'
it('compares the complete message against an independently supplied SDK instruction',()=>{
 const owner=Keypair.generate().publicKey.toBase58(),hash=Keypair.generate().publicKey.toBase58()
 const ix={programAddress:'EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih',accounts:[{address:owner,role:3}],data:[1,2]}
 const wire=compile(owner,hash,ix)
 expect(verifyPhoenixOrder(wire,owner,ix).owner).toBe(owner)
 expect(()=>verifyPhoenixOrder(wire,owner,{...ix,data:[1,3]})).toThrow('changed')
 expect(()=>verifyPhoenixOrder(wire,Keypair.generate().publicKey.toBase58(),ix)).toThrow('payer')
})
