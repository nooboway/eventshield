import {createHash} from 'node:crypto'
import {PublicKey,Keypair,type Connection} from '@solana/web3.js'
import {expect,it,vi} from 'vitest'
import {request} from '../venues/jupiter'
import {prediction} from './order-identity'
import {verifyMarketKey} from './market-key'
vi.mock('../venues/jupiter',()=>({request:vi.fn()}))
it('rejects a substituted transaction key even when its historical on-chain positions are genuine',async()=>{
 const key='b'.repeat(32),a='POLY-intended',b='POLY-substituted'
 const rows=[0,1].map(side=>{
  const holder=Keypair.generate().publicKey
  const data=Buffer.concat([createHash('sha256').update('account:Position').digest().subarray(0,8),holder.toBuffer(),Buffer.from([32,0,0,0]),Buffer.from(key),Buffer.from([side])])
  return {pubkey:Keypair.generate().publicKey,account:{data,owner:new PublicKey(prediction),executable:false}}
 })
 const c={getProgramAccounts:async()=>({value:rows,context:{slot:123}})} as unknown as Connection
 vi.mocked(request).mockImplementation(async path=>{
  const r=rows.find(row=>path==='/positions/'+row.pubkey)!
  return {pubkey:r.pubkey.toString(),ownerPubkey:new PublicKey(r.account.data.subarray(8,40)).toString(),isYes:!!r.account.data[76],marketId:b,marketIdHash:key}
 })
 await expect(verifyMarketKey(c,a,key,'wallet')).rejects.toThrow('different market')
 expect((await verifyMarketKey(c,b,key,'wallet')).witnesses).toHaveLength(2)
 await expect(verifyMarketKey(c,b,'a'.repeat(32),'wallet')).rejects.toThrow('prefix')
 rows[1]=rows[0]
 await expect(verifyMarketKey(c,b,key,'wallet')).rejects.toThrow('Two independent')
})
