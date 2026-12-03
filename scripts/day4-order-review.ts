import {VersionedTransaction} from '@solana/web3.js'
import {inspectRoutedBuy} from '../src/transactions/routed-buy'
import {jupiter} from '../src/venues/jupiter'
import {inspectForReview} from '../src/transactions/review'
import {readRpc} from '../src/rpc/read'
import {PublicKey} from '@solana/web3.js'
import {inflateSync} from 'node:zlib'
async function run(){
const owner='4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a'
const program=new PublicKey('3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp')
const idl=await PublicKey.createWithSeed(PublicKey.findProgramAddressSync([],program)[0],'anchor:idl',program)
const acc=await readRpc(c=>c.getAccountInfo(idl))
if(acc){const def=JSON.parse(inflateSync(acc.data.subarray(44)).toString());console.log(JSON.stringify(def.instructions.filter((i:{name:string})=>/create.*order/i.test(i.name))),JSON.stringify(def.types.filter((i:{name:string})=>/CreateOrder/i.test(i.name))))}else console.log('Anchor IDL absent')
const build=await jupiter.buy(owner,'POLY-1339767',true,5000000n)
let r=await readRpc(c=>inspectForReview(c,build.transaction!,owner))
for(let attempt=1;attempt<6&&r.preSlot!==r.simulationSlot;attempt++)r=await readRpc(c=>inspectForReview(c,build.transaction!,owner))
const terms={owner,marketId:'POLY-1339767',isYes:true,deposit:5000000n,budget:5000000n}
const tx=VersionedTransaction.deserialize(Buffer.from(build.transaction!,'base64'))
const report=await readRpc(async c=>inspectRoutedBuy(c,r,build,terms,(await c.getFeeForMessage(tx.message)).value))
console.log(JSON.stringify({order:build.order,report,preSlot:r.preSlot,simulationSlot:r.simulationSlot}))
}
run().catch(()=>{console.error('Targeted order inspection unavailable');process.exitCode=1})

