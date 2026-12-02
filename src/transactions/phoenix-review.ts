import {PublicKey,VersionedTransaction} from '@solana/web3.js'
import {compile} from './inspect'

const rise='EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih'
type SdkInstruction=Parameters<typeof compile>[2]

/** The expected instruction must be independently built from fresh, approved inputs. */
export function verifyPhoenixOrder(wire:string,owner:string,expected:SdkInstruction){
 if(expected.programAddress!==rise)throw Error('Unexpected Rise deployment')
 const tx=VersionedTransaction.deserialize(Buffer.from(wire,'base64'))
 if(!tx.message.staticAccountKeys[0].equals(new PublicKey(owner)))throw Error('Fee payer changed')
 const expectedTx=VersionedTransaction.deserialize(Buffer.from(compile(owner,tx.message.recentBlockhash,expected),'base64'))
 if(!Buffer.from(tx.message.serialize()).equals(Buffer.from(expectedTx.message.serialize())))
   throw Error('Phoenix accounts, permissions, instructions or order data changed')
 return {program:rise,owner,blockhash:tx.message.recentBlockhash}
}
