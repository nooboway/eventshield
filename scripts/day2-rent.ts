import {PublicKey, Keypair} from '@solana/web3.js'
import {phoenix} from '../src/venues/phoenix'
import {readRpc} from '../src/rpc/read'
const ph=phoenix()
const owner=process.env.PROBE_OWNER||Keypair.generate().publicKey.toBase58()
const fixture='BJsbrDPdpxvzP35TYJ7gmrcumqxVSqwDeEb4Gg3aV4Ax'
const audit=(row:unknown)=>console.log(JSON.stringify(row))
await readRpc(async c=>{
  for(const [label,key] of [['probe',owner],['historical trader',fixture]]){
    const ix=await ph.register(key)
    const account=ix.accounts[5].address
    const info=await c.getAccountInfo(new PublicKey(account))
    if(info&&info.owner.toBase58()!==ix.programAddress)throw Error('Unexpected trader account owner')
    audit({label,account,exists:!!info,bytes:info?.data.length??null,rentLamports:info?await c.getMinimumBalanceForRentExemption(info.data.length):null})
  }
  audit({classicSplTokenAccountBytes:165,rentLamports:await c.getMinimumBalanceForRentExemption(165),conditional:'Only if a classic token account must be created'})
},audit)
