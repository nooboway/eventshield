import {request} from './jupiter'
type Row=Record<string,unknown>
export async function orderHistory(owner:string,order:string){
 const data:Row[]=[]
 for(let start=0;start<2000;){
   const page=await request<{data:Row[];pagination:{hasNext:boolean}}>(
     '/history?'+new URLSearchParams({ownerPubkey:owner,start:String(start),end:String(start+50)}))
   data.push(...page.data.filter(r=>r.orderPubkey===order))
   if(page.pagination?.hasNext===false)return {data,pagination:{hasNext:false}}
   if(!page.data.length||page.pagination?.hasNext!==true)break
   start+=page.data.length
 }
 return {data,pagination:{hasNext:true}}
}
