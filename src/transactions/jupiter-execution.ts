import {request} from '../venues/jupiter'

export function managedContext(execution:unknown){
 if(!execution||typeof execution!=='object')throw Error('Managed Jupiter execution metadata missing')
 const value=execution as {endpoint?:unknown;context?:unknown}
 if(!['/api/v1/execute','/prediction/v1/execute'].includes(String(value.endpoint))||value.context==null)
   throw Error('Unsupported Jupiter managed execution metadata')
 return value.context
}

export async function executeJupiter(wire:string,context:unknown){
 if(process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED!=='true'||context==null)throw Error('Jupiter execution unavailable')
 const result=await request<{signature?:unknown;status?:unknown;error?:unknown;code?:unknown}>('/execute','POST',{signedTransaction:wire,context})
 // Retain a returned transaction identifier even if the venue reports failure.
 // The receipt can then determine the authoritative chain outcome.
 if(typeof result.signature==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(result.signature))return result.signature
 throw Error('Jupiter submission outcome unknown; reconcile the existing order')
}
