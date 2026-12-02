import {expect,it} from 'vitest'
import {PublicKey,Keypair} from '@solana/web3.js'
import {inspectBuyEffects} from './buy-effects'
const owner=Keypair.generate().publicKey,escrow=Keypair.generate().publicKey
const hex=(k:PublicKey)=>Buffer.from(k.toBytes()).toString('hex')
const mint=hex(new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'))
const t={owner:owner.toBase58(),marketId:'fixture',isYes:true,deposit:5000000n,budget:5100000n}
function review(){
 return {version:0,feePayer:t.owner,requiredSigners:[t.owner],instructions:[],accounts:[],lookupTables:[],
 simulationError:null,innerInstructions:[{index:0,instructions:[]}],preSlot:1,simulationSlot:1,
 effects:[{address:t.owner,beforeLamports:10000,afterLamports:5000,beforeProgram:'system',afterProgram:'system',beforeData:'',afterData:''}],
 tokenEffects:[{address:'source',verified:true,mintHex:mint,ownerHex:hex(owner),delta:'-5000000'},{address:'dest',verified:true,mintHex:mint,ownerHex:hex(escrow),delta:'5000000'}],authorization:'verification-required',signatureVerification:false} as const
}
type Review=Parameters<typeof inspectBuyEffects>[0]
it('reconciles simulated token balance movement without a top-level transfer and requires independent escrow identity',()=>{
 const r=structuredClone(review()) as unknown as Review
 expect(inspectBuyEffects(r,t,escrow.toBase58(),5000).reasons).toEqual([])
 expect(inspectBuyEffects(r,t,undefined,5000).reasons).toContain('Unexpected transfer counterparty')
})
it('rejects changed amounts, unrelated token movement, fee mismatch and inconsistent slots',()=>{
 const r=structuredClone(review()) as unknown as Review
 r.simulationSlot++;r.tokenEffects[0].delta='-6000000';r.tokenEffects[1].mintHex='wrong'
 expect(inspectBuyEffects(r,t,escrow.toBase58(),4999).reasons.length).toBeGreaterThanOrEqual(4)
})
