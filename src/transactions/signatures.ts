import {createPublicKey,verify} from 'node:crypto'
import {VersionedTransaction} from '@solana/web3.js'

export function inspectSignatures(tx:VersionedTransaction){
 const message=tx.message.serialize()
 return tx.message.staticAccountKeys.slice(0,tx.message.header.numRequiredSignatures).map((key,index)=>{
   const signature=tx.signatures[index]
   if(!signature.some(Boolean))return {key:key.toBase58(),status:'missing' as const}
   const publicKey=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),key.toBuffer()]),format:'der',type:'spki'})
   return {key:key.toBase58(),status:verify(null,message,publicKey,signature)?'valid' as const:'invalid' as const}
 })
}
