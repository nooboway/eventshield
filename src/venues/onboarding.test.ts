import {afterEach,expect,it,vi} from 'vitest'
import {submitOnboarding} from './onboarding'
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})
it('rejects delegated submission before any external request when execution is disabled',async()=>{
 vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','false')
 const fetch=vi.fn()
 vi.stubGlobal('fetch',fetch)
 await expect(submitOnboarding('fixture',{})).rejects.toThrow('Execution disabled')
 expect(fetch).not.toHaveBeenCalled()
})
