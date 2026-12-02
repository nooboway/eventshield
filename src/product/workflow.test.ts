import {expect,it} from 'vitest'
import {advance} from './workflow'
import {cached} from './cache'
it('rejects duplicate submission and blocks second leg on partial fills',()=>{
 expect(()=>advance('submitted','submit','open')).toThrow()
 expect(()=>advance('partial','prepare resized perp','open')).toThrow()
 expect(advance('confirmed','partial fill','open')).toBe('partial')
 expect(advance('partial','terminal fill','open')).toBe('hedge reconciled')
 expect(advance('perp prepared','decline','open')).toBe('standalone hedge')
 expect(()=>advance('unknown','submit','existing')).toThrow()
})
it('coalesces same-key in-flight reads and isolates different owners',async()=>{
 let n=0;const f=async()=>++n
 expect(await Promise.all([cached('a',100,f),cached('a',100,f),cached('b',100,f)])).toEqual([1,1,2])
})
