import {tokenEffects} from './effects'
import {Connection, VersionedTransaction} from '@solana/web3.js'

/** Keep an incomplete simulation inspectable without granting authorization. */
export async function inspectForReview(connection: Connection, wire: string, owner: string) {
  const tx = VersionedTransaction.deserialize(Buffer.from(wire, 'base64'))
  const msg = tx.message
  const tables = await Promise.all(msg.addressTableLookups.map(async lookup => {
    const table = await connection.getAddressLookupTable(lookup.accountKey, {commitment:'confirmed'})
    if (!table.value) throw Error('Unresolved address lookup table: '+lookup.accountKey)
    return table.value
  }))
  const keys = msg.getAccountKeys({addressLookupTableAccounts: tables})
  const accounts = Array.from({length:keys.length}, (_,i) => keys.get(i)!)
  const signers = accounts.slice(0,msg.header.numRequiredSignatures).map(String)
  if (!signers.includes(owner)) throw Error('Wallet is not a required signer')
  const instructions = msg.compiledInstructions.map(ix => ({
    program:String(accounts[ix.programIdIndex]),
    accounts:Array.from(ix.accountKeyIndexes, i => String(accounts[i])),
    data:Buffer.from(ix.data).toString('hex')
  }))
  const writable = accounts.filter((_,i) => msg.isAccountWritable(i))
  let before = await connection.getMultipleAccountsInfoAndContext(writable,{commitment:'confirmed'})
  const simulation = await connection.simulateTransaction(tx,{
    sigVerify:false,replaceRecentBlockhash:false,innerInstructions:true,commitment:'confirmed',
    minContextSlot:before.context.slot,accounts:{encoding:'base64',addresses:writable.map(String)}
  })
  // A confirmed read at the simulation slot provides the exact pre-state for
  // that bank. A later slot still fails the caller's slot-equality check.
  if(before.context.slot!==simulation.context.slot){
    const snapshot=await connection.getMultipleAccountsInfoAndContext(writable,{commitment:'confirmed',minContextSlot:simulation.context.slot})
    if(snapshot.context.slot===simulation.context.slot)before=snapshot
  }
  const effects = writable.map((key,i) => {
    const pre = before.value[i], post = simulation.value.accounts?.[i]
    return {postStateReturned:Array.isArray(simulation.value.accounts)&&i<simulation.value.accounts.length,address:String(key),beforeLamports:pre?.lamports??null,afterLamports:post?.lamports??null,
      beforeProgram:pre?.owner.toString()??null,afterProgram:post?.owner??null,
      beforeData:pre?.data.toString('base64')??null,afterData:post?.data?.[0]??null}
  })
  return {version:tx.version,feePayer:String(accounts[0]),requiredSigners:signers,
    instructions,accounts:accounts.map(String),lookupTables:tables.map(t=>String(t.key)),
    simulationLogs:simulation.value.logs??[],simulationError:simulation.value.err,innerInstructions:simulation.value.innerInstructions??null,
    preSlot:before.context.slot,simulationSlot:simulation.context.slot,effects,
    tokenEffects:tokenEffects(effects),authorization:'verification-required',signatureVerification:false}
}
