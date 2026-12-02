import {it,expect} from 'vitest'
import {verifyHistory,observationWindow} from './history'
const d=86400000,m=60000
it('confirms daily extrema at minute precision and preserves equality',async()=>{
 const seen:string[]=[]
 const r=await verifyHistory(d,2*d,50000000n,true,async(i,f,e)=>{
 seen.push(i);const step=i==='1d'?d:m
 return Array.from({length:(e-f)/step},(_,k)=>[f+k*step,'55','60','50','56','1',f+(k+1)*step-1])
 });expect(seen).toContain('1m');expect(r.state).toBe('prior_touch_verified')
})
it('never establishes absence from a gap, malformed price or in-progress interval',async()=>{
 for(const rows of [[],[[m,'1','3','2','2','1',2*m-1]],[[0,'1','1','2','2','1',m-1]]]){
 expect((await verifyHistory(0,m,1n,true,async()=>rows as never)).state).toBe('unknown')}
})
it('covers both partial days and interior daily candles',async()=>{
 const r=await verifyHistory(d-m,2*d+m,1n,true,async(i,f,e)=>{const step=i==='1d'?d:m;return Array.from({length:(e-f)/step},(_,k)=>[f+k*step,'2','3','2','2','1',f+(k+1)*step-1])})
 expect(r.state).toBe('no_prior_touch_verified')
})
it('converts the exact winter ET start and inclusive final minute',()=>{
 expect(observationWindow('between November 24, 2025, 14:00 and December 31, 2026, 23:59 in the ET timezone')).toEqual({start:Date.parse('2025-11-24T19:00Z'),end:Date.parse('2027-01-01T05:00Z')})
})

it('does not treat upstream failure as absence',async()=>{const r=await verifyHistory(0,m,1n,true,async()=>{throw Error('429')});expect(r.state).toBe('unknown');expect(r.complete).toBe(false)})

