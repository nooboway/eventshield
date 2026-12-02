import {expect,it} from 'vitest'
import {tokenEffects} from './effects'
const packed=(amount:bigint,delegate=false)=>{
 const b=Buffer.alloc(165);b.writeBigUInt64LE(amount,64);b[72]=Number(delegate);return b.toString('base64')
}
const program='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const row={address:'synthetic',beforeProgram:program,afterProgram:program,beforeLamports:1,afterLamports:1,beforeData:packed(5000001n),afterData:packed(1n)}
it('reads escrow-sized token deltas independently of top-level transfer instructions',()=>{
 expect(tokenEffects([row])[0]).toMatchObject({verified:true,delta:'-5000000'})
})
it('refuses to classify authority changes or closures as normal token movements',()=>{
 for(const afterData of [packed(1n,true),null])expect(tokenEffects([{...row,afterData}])[0].verified).toBe(false)
})
