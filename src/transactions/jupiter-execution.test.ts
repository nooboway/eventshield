import {afterEach,expect,it,vi} from 'vitest'
import {executeJupiter,managedContext} from './jupiter-execution'
import {request} from '../venues/jupiter'
vi.mock('../venues/jupiter',()=>({request:vi.fn()}))
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks()})
it('maps managed metadata to the fixed Prediction endpoint and preserves context',async()=>{
 const original={type:'prediction',nested:['fixture']}
 expect(managedContext({endpoint:'/api/v1/execute',context:original})).toBe(original)
 expect(()=>managedContext({endpoint:'https://other.example/execute',context:original})).toThrow()
 vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','false')
 await expect(executeJupiter('fixture',original)).rejects.toThrow()
 expect(request).not.toHaveBeenCalled()
 vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','true')
 vi.mocked(request).mockResolvedValue({status:'pending'})
 await expect(executeJupiter('fixture',original)).rejects.toThrow('outcome unknown')
 expect(request).toHaveBeenCalledExactlyOnceWith('/execute','POST',{signedTransaction:'fixture',context:original})
})
