import {afterEach,expect,it,vi} from 'vitest'
import {randomBytes} from 'node:crypto'
import {currentApproval,keepVerifiedApproval} from './submission'
import {type Approval} from './envelope'
import {registrationOnboarder,registrationOwner,registrationTrader} from './step1'
afterEach(()=>vi.unstubAllEnvs())
it('restricts issuance and redemption to the registration environment, owner, action and spending cap',()=>{
 vi.stubEnv('EVENTSHIELD_APPROVAL_SECRET',randomBytes(32).toString('base64'))
 vi.stubEnv('EVENTSHIELD_EXECUTION_SCOPE','phoenix-registration-step1')
 vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL','eventshield-step1.vercel.app')
 const a:Approval={digest:'fixture',owner:registrationOwner,source:'phoenix',venue:'phoenix',intent:'onboarding',
  network:'solana:mainnet',order:registrationTrader,delegatedSigner:registrationOnboarder,expires:Date.now()+15000,lastValidHeight:100,
  effects:{rent:27879040,fee:10000,capabilityFlags:62},context:{traderAuthority:registrationOwner,txFeePayer:registrationOwner,maxPositions:128,traderPdaIndex:0,traderSubaccountIndex:0}}
 vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','false')
 expect(keepVerifiedApproval(a,[])).toBeNull()
 vi.stubEnv('EVENTSHIELD_LIVE_EXECUTION_ENABLED','true')
 const ticket=keepVerifiedApproval(a,[])!
 expect(currentApproval(ticket)).toEqual(a)
 for(const change of [{owner:'other'},{source:'rpc'},{source:'jupiter'},{intent:'deposit'},{intent:'withdraw'},
  {intent:'reduce'},{intent:'buy'},{intent:'sell'},{intent:'claim'},{order:'other'},{effects:{rent:27879040,fee:10001,capabilityFlags:62}}]){
  expect(keepVerifiedApproval({...a,...change} as Approval,[])).toBeNull()
 }
 vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL','eventshield-eta.vercel.app')
 expect(currentApproval(ticket)).toBeNull()
 expect(keepVerifiedApproval(a,[])).toBeNull()
})
