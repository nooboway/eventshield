import {analysis} from '../src/product/analysis'
import {POST} from '../src/app/api/prepare/route'
async function run(){
 if([process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED,process.env.NEXT_PUBLIC_LIVE_EXECUTION_ENABLED].includes('true'))throw Error('Requires disabled execution')
 const body={action:'open-hedge',mode:'Simulate',owner:'4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a',id:'POLY-1339767',qty:'0.0015',side:'long',budget:'5.01',target:'100',days:'27',fee:'0'}
 const model=await analysis(new URLSearchParams(body))
 console.log(JSON.stringify({suitable:model.result.suitable,reasons:model.result.quality.reasons,history:model.history?.state,historyReason:model.history?.reason,indicativeWarning:model.plan?.warning}))
 const response=await POST(new Request('http://localhost/api/prepare',{method:'POST',headers:{origin:'http://localhost',host:'localhost'},body:JSON.stringify(body)}))
 const {error,details,diagnosticReview,approval}=await response.json()
 console.log(JSON.stringify({error,simulation:details&&{preSlot:details.preSlot,slot:details.simulationSlot,error:details.simulationError,programs:details.instructions.map((i:{program:string})=>i.program)},quote:details?.quote,finances:details?.finances,funding:details?.funding,diagnosticReview,executionApprovalPresent:!!approval}))
 if(!diagnosticReview||approval)process.exitCode=1
}
run().catch(()=>{console.error('Production preparation unavailable');process.exitCode=1})
