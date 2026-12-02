const headers = {'cache-control':'no-store'}
export async function GET() {
  const configured = process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED === 'true'
  return Response.json({configured, authorizationAvailable:false}, {headers})
}
export async function POST() {
  if (process.env.EVENTSHIELD_LIVE_EXECUTION_ENABLED !== 'true')
    return Response.json({error:'Live execution disabled'}, {status:403,headers})
  return Response.json({error:'Verified execution context required'}, {status:409,headers})
}
