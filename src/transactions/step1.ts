import type {Approval} from './envelope'

export const registrationOwner='4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a'
export const registrationTrader='aKGTNdvaDCU2xRizpvUyK4C4N7a7hU1SJNVmPUmKLaB'
export const registrationOnboarder='EzkM8YbCkBLaCqX2cdxtMyxfTLpKui3mWQWnhe5w2P4Z'

export function permitsApproval(a:Approval){
 const context=a.context as Record<string,unknown>|null
 const effects=a.effects as Record<string,unknown>|null
 return process.env.EVENTSHIELD_EXECUTION_SCOPE==='phoenix-registration-step1'&&
  process.env.VERCEL_PROJECT_PRODUCTION_URL==='eventshield-step1.vercel.app'&&
  a.source==='phoenix'&&a.venue==='phoenix'&&a.network==='solana:mainnet'&&a.intent==='onboarding'&&
  a.owner===registrationOwner&&a.order===registrationTrader&&a.delegatedSigner===registrationOnboarder&&
  context?.traderAuthority===a.owner&&context.txFeePayer===a.owner&&context.maxPositions===128&&
  context.traderPdaIndex===0&&context.traderSubaccountIndex===0&&
  effects?.rent===27879040&&effects.fee===10000&&effects.capabilityFlags===62
}
