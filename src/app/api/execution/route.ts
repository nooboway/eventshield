import {currentApproval,submitReviewed} from '../../../transactions/submission'
const headers = {'cache-control':'no-store'}
export async function GET(req:Request) {
  const configured = process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED === 'true'
  const id=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1]
  const country=req.headers.get('x-vercel-ip-country')
  if(process.env.VERCEL&&(!country||['US','KR'].includes(country)))return Response.json({configured,authorizationAvailable:false},{headers})
  return Response.json({configured,authorizationAvailable:!!id&&!!currentApproval(id)}, {headers})
}
export async function POST(req:Request) {
  if (process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED !== 'true')
    return Response.json({error:'Live execution disabled'}, {status:403,headers})
  if(!req||req.headers.get('origin')!==new URL(req.url).origin)return Response.json({error:'Same origin required'},{status:403,headers})
  const country=req.headers.get('x-vercel-ip-country')
  if(process.env.VERCEL&&(!country||['US','KR'].includes(country)))return Response.json({error:'Region unavailable'},{status:403,headers})
  try{
    const {review,wire}=await req.json()
    if(typeof review!=='string'||typeof wire!=='string'||wire.length>1800||!currentApproval(review))return Response.json({error:'Verified execution context required'},{status:409,headers})
    return Response.json({signature:await submitReviewed(review,wire)},{headers})
  }catch{return Response.json({error:'Submission unavailable or outcome unknown. Reconcile the original receipt.'},{status:409,headers})}
}


