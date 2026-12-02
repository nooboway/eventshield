import {expect,it,vi} from 'vitest'
import {AddressLookupTableAccount,Connection,Keypair,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import {inspectForReview} from './review'
it('requires resolved v0 lookup keys and distinguishes failed simulation from a fill',async()=>{
 const owner=Keypair.generate().publicKey,loaded=Keypair.generate().publicKey,program=Keypair.generate().publicKey
 const table=new AddressLookupTableAccount({key:Keypair.generate().publicKey,state:{deactivationSlot:2n**64n-1n,lastExtendedSlot:1,lastExtendedSlotStartIndex:0,addresses:[loaded]}})
 const ix=new TransactionInstruction({programId:program,keys:[{pubkey:loaded,isWritable:true,isSigner:false}],data:Buffer.alloc(0)})
 const wire=Buffer.from(new VersionedTransaction(new TransactionMessage({payerKey:owner,recentBlockhash:program.toBase58(),instructions:[ix]}).compileToV0Message([table])).serialize()).toString('base64')
 const rpc={getAddressLookupTable:vi.fn(async()=>({value:null as AddressLookupTableAccount|null})),
 getMultipleAccountsInfoAndContext:vi.fn(async()=>({context:{slot:123},value:[null,null]})),
 simulateTransaction:vi.fn(async()=>({context:{slot:123},value:{err:'AccountNotFound',accounts:null}}))}
 const c=rpc as unknown as Connection
 await expect(inspectForReview(c,wire,owner.toBase58())).rejects.toThrow('Unresolved')
 rpc.getAddressLookupTable.mockResolvedValue({value:table})
 const result=await inspectForReview(c,wire,owner.toBase58())
 expect(result.instructions[0].accounts).toContain(loaded.toBase58())
 expect(result.simulationError).toBe('AccountNotFound')
 expect(result.authorization).toBe('verification-required')
 expect(rpc.simulateTransaction).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({sigVerify:false,innerInstructions:true,replaceRecentBlockhash:false,minContextSlot:123}))
})
