import {jupiter,request} from '../../../venues/jupiter'
export async function GET(req:Request){
  const country=req.headers.get('x-vercel-ip-country')
  if(process.env.VERCEL && (!country || ['US','KR'].includes(country))) return Response.json({error:'Region unavailable'},{status:403})
  const q=new URL(req.url).searchParams
  try{
    if(q.get('view')==='status') return Response.json(await request('/trading-status'))
    const category=q.get('category')
    if(category==='crypto'||category==='economics') return Response.json(await jupiter.events(category))
    return Response.json({error:'Select a category or status view'},{status:400})
  }catch{return Response.json({error:'Venue unavailable'},{status:502})}
}


