import {afterEach,expect,it,vi} from 'vitest'
import {jupiter} from './jupiter'
afterEach(()=>vi.unstubAllGlobals())
it('preserves decimal orderbook depth without binary rounding',async()=>{
  vi.stubGlobal('fetch',async()=>new Response('{"yes":[[50,9007199254740993.01]],"no":[]}'))
  expect((await jupiter.book('fixture')).yes[0]).toEqual(['50','9007199254740993.01'])
})
it('retains the upstream rejection and status',async()=>{
  vi.stubGlobal('fetch',async()=>new Response('{"code":"INSUFFICIENT_FUNDS"}',{status:400}))
  await expect(jupiter.buy('owner','market',true,5000000n)).rejects.toThrow('HTTP 400 {"code":"INSUFFICIENT_FUNDS"}')
})

