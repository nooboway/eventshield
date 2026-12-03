import {VersionedTransaction,Connection,PublicKey,TransactionInstruction,TransactionMessage} from '@solana/web3.js'
export function inspect(wire:string){
  const tx=VersionedTransaction.deserialize(Buffer.from(wire,'base64'))
  return {version:tx.version,requiredSigners:tx.message.staticAccountKeys.slice(0,tx.message.header.numRequiredSignatures).map(String),
    instructions:tx.message.compiledInstructions.map(i=>({program:String(tx.message.staticAccountKeys[i.programIdIndex]),accounts:Array.from(i.accountKeyIndexes),data:Buffer.from(i.data).toString('hex')})),
    lookupTables:tx.message.addressTableLookups.map(x=>String(x.accountKey))}
}
export function compile(owner:string,blockhash:string,ix:{programAddress:string;accounts:readonly {address:string;role:number}[];data:ArrayLike<number>}){
  return compileMany(owner,blockhash,[ix])
}
export function compileMany(owner:string,blockhash:string,ixs:Parameters<typeof compile>[2][]){
  const instructions=ixs.map(ix=>new TransactionInstruction({programId:new PublicKey(ix.programAddress),keys:ix.accounts.map(a=>({pubkey:new PublicKey(a.address),isSigner:(a.role&2)!==0,isWritable:(a.role&1)!==0})),data:Buffer.from(ix.data)}))
  const message=new TransactionMessage({payerKey:new PublicKey(owner),recentBlockhash:blockhash,instructions}).compileToV0Message()
  return Buffer.from(new VersionedTransaction(message).serialize()).toString('base64')
}
export function simulate(connection:Connection,wire:string){
  return connection.simulateTransaction(VersionedTransaction.deserialize(Buffer.from(wire,'base64')),{sigVerify:false,replaceRecentBlockhash:true,commitment:'confirmed'})
}



