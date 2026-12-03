import {decodeWithdrawQueueHeader} from '@ellipsis-labs/rise'
import {phoenix} from '../src/venues/phoenix'
import { Connection, PublicKey } from '@solana/web3.js'

const address = process.env.DAY4_TEST_WALLET_PUBKEY
if (!address) throw Error('Set DAY4_TEST_WALLET_PUBKEY to the designated public address')
const owner = new PublicKey(address)
if (!process.env.HELIUS_RPC_URL) throw Error('Set HELIUS_RPC_URL')
const rpc = new Connection(process.env.HELIUS_RPC_URL, 'confirmed')
const mint = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
async function inspect() {
  const [sol, accounts] = await Promise.all([
    rpc.getBalanceAndContext(owner),
    rpc.getParsedTokenAccountsByOwner(owner, { mint }),
  ])
  const microUsdc = accounts.value.reduce((sum, row) =>
    sum + BigInt(row.account.data.parsed.info.tokenAmount.amount), 0n)
  const venue=phoenix()
  const [trader,registration,tokenRent,sampleTraderRent]=await Promise.all([
    venue.trader(owner.toBase58()),venue.register(owner.toBase58()),
    rpc.getMinimumBalanceForRentExemption(165),rpc.getMinimumBalanceForRentExemption(5360)
  ])
  const registrationAccounts=await rpc.getMultipleAccountsInfoAndContext(registration.accounts.map(a=>new PublicKey(a.address)))
  // Day 1 exchange snapshot. Require matching deployed ownership before decoding.
  const queueAddress=new PublicKey('3c3NTwpg7yW91FxijkHBXwVH1xUifun3Z8TC5eW5Si3K')
  const queue=await rpc.getAccountInfoAndContext(queueAddress)
  const withdrawal=queue.value?.owner.toBase58()===registration.programAddress?decodeWithdrawQueueHeader(queue.value.data):null
  console.log(JSON.stringify({ owner: owner.toBase58(), solSlot: sol.context.slot,
    queueAddress,queueSlot:queue.context.slot,withdrawal,subaccounts:trader.snapshot.subaccounts.length, registrationSlot:registrationAccounts.context.slot,
    registrationAccounts:registration.accounts.map((a,i)=>({address:a.address,role:a.role,exists:!!registrationAccounts.value[i]})),
    tokenRent,sampleTraderRent,closureReserve:null,lamports: sol.value, usdcSlot: accounts.context.slot, usdcAccounts: accounts.value.length,
    microUsdc: microUsdc.toString() },(_,value)=>typeof value==='bigint'?value.toString():value))
}
inspect().catch(error => { console.error('Account inspection unavailable',String(error?.message??'Unknown error').replace(/https?:\/\/\S+/g,'[upstream]')); process.exitCode = 1 })



