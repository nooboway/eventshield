import {createHash} from 'node:crypto'
import {PublicKey} from '@solana/web3.js'
import type {inspectForReview} from './review'
export type Review = Awaited<ReturnType<typeof inspectForReview>>
export const prediction='3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp'
export const mint='JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD'
export const token='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const associated='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
export const system='11111111111111111111111111111111'
export const compute='ComputeBudget111111111111111111111111111111'
export function ata(owner:string){
 return PublicKey.findProgramAddressSync([owner,token,mint].map(x=>new PublicKey(x).toBuffer()),new PublicKey(associated))[0].toBase58()
}
function fields(data:Buffer){
 let offset=0
 const take=(n:number)=>{if(n<0||offset+n>data.length)throw Error('Truncated order data');const b=data.subarray(offset,offset+n);offset+=n;return b}
 return {take,key:()=>new PublicKey(take(32)).toBase58(),str:()=>new TextDecoder('utf-8',{fatal:true}).decode(take(take(4).readUInt32LE())),u64:()=>take(8).readBigUInt64LE(),byte:()=>take(1)[0],end:()=>offset===data.length}
}
function discriminator(name:string){return createHash('sha256').update(name).digest().subarray(0,8)}
export function positionFields(data:string){
 const f=fields(Buffer.from(data,'base64'))
 if(!f.take(8).equals(discriminator('account:Position')))throw Error('Position discriminator mismatch')
 const owner=f.key(),market=f.str(),side=f.byte(),claimed=f.byte()
 f.take(16)
 const contracts=f.u64(),cost=f.u64(),open=f.take(4).readUInt32LE()
 f.take(25)
 if(f.byte()!==1)throw Error('Unsupported contract units')
 return {owner,market,side,claimed,contracts,cost,open}
}
export function inspectIdentity(review:Review,o:Record<string,unknown>,intent:{owner:string;position:string;marketKey:string;yes:boolean;buy:boolean;quantity:string;price:string;deposit:string}){
 const xs=review.instructions.filter(i=>i.program===prediction)
 if(xs.length!==1)throw Error('Expected one Prediction instruction')
 const ix=xs[0],a=ix.accounts,f=fields(Buffer.from(ix.data,'hex')),order=String(o.orderPubkey)
 const vault=PublicKey.findProgramAddressSync([Buffer.from('vault'),new PublicKey(mint).toBuffer()],new PublicKey(prediction))[0].toBase58()
 if(a.length!==13||a[0]!==intent.owner||a[1]!==intent.owner||a[2]===intent.owner||!review.requiredSigners.includes(a[2])||a[3]!==vault||a[4]!==intent.position||a[5]!==order||a[7]!==ata(intent.owner)||a[8]!==mint||a[9]!==ata(order)||a[10]!==token||a[11]!==associated||a[12]!==system)throw Error('Prediction account role mismatch')
 if(!f.take(8).equals(discriminator('global:create_order2'))||f.str()!==o.externalOrderId||f.str()!==intent.marketKey||f.byte()!==Number(intent.yes)||f.byte()!==Number(intent.buy)||f.u64().toString()!==intent.quantity||f.u64().toString()!==intent.price||f.u64().toString()!==intent.deposit||f.take(3).some(Boolean)||!f.end())throw Error('CreateOrder2 arguments differ from intent')
 const e=review.effects.find(e=>e.address===order)
 if(!e?.postStateReturned||e.beforeLamports!==null||e.afterProgram!==prediction||!e.afterData)throw Error('New Prediction order unavailable')
 const post=fields(Buffer.from(e.afterData,'base64'))
 if(!post.take(8).equals(discriminator('account:Order'))||post.key()!==intent.owner||post.key()!==intent.position||post.byte()!==0||post.str()!==intent.marketKey||post.byte()!==Number(intent.yes)||post.byte()!==Number(intent.buy))throw Error('Simulated order identity mismatch')
 post.take(8)
 if(post.u64().toString()!==intent.quantity||post.u64().toString()!==intent.price)throw Error('Simulated order limits mismatch')
 return ix
}
