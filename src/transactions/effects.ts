const tokenProgram='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export interface AccountEffect{
 address:string;beforeProgram:string|null;afterProgram:string|null;beforeData:string|null;afterData:string|null;
 beforeLamports:number|null;afterLamports:number|null
}
export function tokenEffects(rows:AccountEffect[]){
 return rows.filter(row=>row.beforeProgram===tokenProgram||row.afterProgram===tokenProgram).map(row=>{
   const decode=(data:string|null)=>{
     if(!data)return null
     const raw=Buffer.from(data,'base64')
     if(raw.length!==165)return null
     return {mint:raw.subarray(0,32).toString('hex'),owner:raw.subarray(32,64).toString('hex'),
       amount:raw.readBigUInt64LE(64),authorityData:raw.subarray(72).toString('hex')}
   }
   const before=decode(row.beforeData),after=decode(row.afterData)
   if(!before||!after)return {address:row.address,verified:false,reason:'Token initialization, closure or unsupported layout requires verification'}
   if(row.beforeProgram!==row.afterProgram||before.owner!==after.owner||before.mint!==after.mint||before.authorityData!==after.authorityData)
     return {address:row.address,verified:false,reason:'Token authority, mint, delegate or account state changed'}
   return {address:row.address,verified:true,mintHex:before.mint,ownerHex:before.owner,delta:(after.amount-before.amount).toString()}
 })
}
