import {afterEach, expect, it, vi} from 'vitest'
import {GET,POST} from './route'
afterEach(()=>vi.unstubAllEnvs())
it('refuses submission despite a public live flag',async()=>{
  vi.stubEnv('NEXT_PUBLIC_LIVE_EXECUTION_ENABLED','true')
  vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','false')
  expect((await POST()).status).toBe(403)
  expect(await (await GET()).json()).toEqual({configured:false,authorizationAvailable:false})
})
