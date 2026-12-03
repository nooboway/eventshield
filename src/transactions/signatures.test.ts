import {expect,it} from 'vitest'
import {Keypair,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import {inspectSignatures} from './signatures'
it('distinguishes valid existing signatures from absent or modified signatures',()=>{
 const wallet=Keypair.generate()
 const message=new TransactionMessage({payerKey:wallet.publicKey,recentBlockhash:Keypair.generate().publicKey.toBase58(),instructions:[]}).compileToV0Message()
 const tx=new VersionedTransaction(message)
 expect(inspectSignatures(tx)[0].status).toBe('missing')
 tx.sign([wallet])
 expect(inspectSignatures(tx)[0].status).toBe('valid')
 tx.signatures[0][0]^=1
 expect(inspectSignatures(tx)[0].status).toBe('invalid')
})
