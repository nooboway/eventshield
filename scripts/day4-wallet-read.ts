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
  console.log(JSON.stringify({ owner: owner.toBase58(), solSlot: sol.context.slot,
    lamports: sol.value, usdcSlot: accounts.context.slot, usdcAccounts: accounts.value.length,
    microUsdc: microUsdc.toString() }))
}
inspect().catch(() => { console.error('RPC account inspection unavailable'); process.exitCode = 1 })
