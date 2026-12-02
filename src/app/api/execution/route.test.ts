import {afterEach, expect, it, vi} from 'vitest'
import {GET,POST} from './route'
afterEach(()=>vi.unstubAllEnvs())
it('refuses submission despite a public live flag',async()=>{
  vi.stubEnv('NEXT_PUBLIC_LIVE_EXECUTION_ENABLED','true')
  vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','false')
  expect((await POST(new Request('http://localhost/api/execution',{method:'POST'}))).status).toBe(403)
  expect(await (await GET(new Request('http://localhost/api/execution'))).json()).toEqual({configured:false,authorizationAvailable:false})
})

