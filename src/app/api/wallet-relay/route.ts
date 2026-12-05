import {
  checkRelayRateLimit,
  claimRelayCallback,
  depositRelayCallback,
  isRelayConfigured,
  registerRelayRequest,
} from '../../../wallet/relay-store'

const headers={'cache-control':'no-store'}

function clientIp(req:Request):string{
  const fwd=req.headers.get('x-forwarded-for')
  if(fwd)return fwd.split(',')[0].trim()
  return req.headers.get('x-real-ip')?.trim()||'local'
}

export async function GET(){
  return Response.json({configured:isRelayConfigured()},{headers})
}

export async function POST(req:Request){
  const expectedOrigin=new URL(req.url).origin
  if(req.headers.get('origin')!==expectedOrigin){
    return Response.json({error:'Same origin required'},{status:403,headers})
  }
  if(!checkRelayRateLimit(clientIp(req))){
    return Response.json({error:'Too many relay requests. Wait a moment and try again.'},{status:429,headers})
  }
  let body:Record<string,unknown>
  try{
    const text=await req.text()
    if(text.length>16384)return Response.json({error:'Payload too large'},{status:413,headers})
    body=JSON.parse(text) as Record<string,unknown>
  }catch{
    return Response.json({error:'Invalid JSON body'},{status:400,headers})
  }

  if(body.action==='register'){
    const result=await registerRelayRequest({
      requestId:body.requestId,
      claimHash:body.claimHash,
      kind:body.kind,
      wallet:body.wallet,
      origin:expectedOrigin,
    })
    return result.ok
      ?Response.json({registered:true,expiresAt:result.expiresAt},{headers})
      :Response.json({error:result.error},{status:result.status,headers})
  }

  if(body.action==='deposit'){
    const result=await depositRelayCallback({
      requestId:body.requestId,
      origin:expectedOrigin,
      payload:body,
    })
    return result.ok
      ?Response.json({deposited:true,kind:result.kind,wallet:result.wallet},{headers})
      :Response.json({error:result.error},{status:result.status,headers})
  }

  if(body.action==='claim'){
    const result=await claimRelayCallback({
      requestId:body.requestId,
      claimToken:body.claimToken,
      origin:expectedOrigin,
    })
    if(!result.ok)return Response.json({error:result.error},{status:result.status,headers})
    if(result.status==='pending')return Response.json({status:'pending'},{status:202,headers})
    return Response.json({status:'ready',kind:result.kind,wallet:result.wallet,callback:result.callback},{headers})
  }

  return Response.json({error:'Unsupported relay action'},{status:400,headers})
}
