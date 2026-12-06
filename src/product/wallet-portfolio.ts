import {PublicKey,type Connection} from '@solana/web3.js'

export const SPL_TOKEN_PROGRAM=new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
export const TOKEN_2022_PROGRAM=new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')

export interface TokenMetadata {
  symbol:string
  name:string
}

export const KNOWN_MINTS:Record<string,TokenMetadata>={
  'So11111111111111111111111111111111111111112':{symbol:'SOL',name:'Wrapped SOL'},
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v':{symbol:'USDC',name:'USD Coin'},
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB':{symbol:'USDT',name:'Tether USD'},
  'JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD':{symbol:'JupUSD',name:'Jupiter USD'},
  '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh':{symbol:'wBTC',name:'Wrapped BTC (Portal)'},
  '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs':{symbol:'wETH',name:'Wrapped ETH (Portal)'},
  'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN':{symbol:'JUP',name:'Jupiter'},
  'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn':{symbol:'JitoSOL',name:'Jito Staked SOL'},
  'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So':{symbol:'mSOL',name:'Marinade Staked SOL'},
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263':{symbol:'BONK',name:'Bonk'},
}

export interface RawTokenAccountInput {
  mint:string
  rawAmount:bigint
  decimals:number
  program:'spl-token'|'token-2022'
}

export interface WalletHolding {
  mint:string
  symbol:string
  name:string
  program:'native'|'spl-token'|'token-2022'
  decimals:number
  rawAmount:string
  uiAmount:string
  priceStatus:'priced'|'unpriced'
  unitPriceMicro:string|null
  usdValueMicro:string|null
  accountCount:number
}

export interface WalletPortfolioSnapshot {
  address:string
  slot:number
  refreshedAt:number
  totalPricedUsdMicro:string
  pricedCount:number
  unpricedCount:number
  solLamports:string
  solUi:string
  usdcMicro:string
  usdcUi:string
  holdings:WalletHolding[]
}

export function formatUnits(raw:bigint,decimals:number,maxFrac=4):string{
  if(decimals<=0)return raw.toString()
  const base=10n**BigInt(decimals)
  const whole=raw/base
  const frac=(raw%base).toString().padStart(decimals,'0')
  const clipped=frac.slice(0,Math.min(decimals,maxFrac)).replace(/0+$/,'')
  return clipped?whole.toString()+'.'+clipped:whole.toString()
}

export function buildWalletPortfolio(params:{
  address:string
  slot:number
  refreshedAt:number
  solLamports:bigint
  tokenAccounts:RawTokenAccountInput[]
  pricesMicro:Readonly<Record<string,bigint>>
}):WalletPortfolioSnapshot{
  const {address,slot,refreshedAt,solLamports,tokenAccounts,pricesMicro}=params
  const holdings:WalletHolding[]=[]

  const solPrice=pricesMicro['So11111111111111111111111111111111111111112']??null
  const solUsd=solPrice!==null?(solLamports*solPrice)/1_000_000_000n:null
  if(solLamports>0n){
    holdings.push({
      mint:'native:SOL',
      symbol:'SOL',
      name:'Solana',
      program:'native',
      decimals:9,
      rawAmount:solLamports.toString(),
      uiAmount:formatUnits(solLamports,9,9),
      priceStatus:solUsd!==null?'priced':'unpriced',
      unitPriceMicro:solPrice!==null?solPrice.toString():null,
      usdValueMicro:solUsd!==null?solUsd.toString():null,
      accountCount:1,
    })
  }

  // Aggregate multiple token accounts per mint using exact BigInt amounts
  const byMint=new Map<string,{raw:bigint;decimals:number;program:'spl-token'|'token-2022';count:number}>()
  for(const acc of tokenAccounts){
    if(acc.rawAmount<=0n)continue
    const existing=byMint.get(acc.mint)
    if(existing){
      if(existing.decimals!==acc.decimals||existing.program!==acc.program)throw Error('Inconsistent mint metadata')
      existing.raw+=acc.rawAmount
      existing.count+=1
    }else{
      byMint.set(acc.mint,{raw:acc.rawAmount,decimals:acc.decimals,program:acc.program,count:1})
    }
  }

  let usdcMicro=0n
  for(const [mint,agg] of byMint.entries()){
    if(mint==='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')usdcMicro+=agg.raw
    const meta=KNOWN_MINTS[mint]
    const symbol=meta?.symbol??(mint.slice(0,4)+'…'+mint.slice(-4))
    const name=meta?.name??'Unknown SPL Token'
    const quote=pricesMicro[mint]
    const unitPrice=meta&&quote>0n?quote:null
    const scale=10n**BigInt(agg.decimals)
    const usdVal=unitPrice!==null?(agg.raw*unitPrice)/scale:null
    holdings.push({
      mint,
      symbol,
      name,
      program:agg.program,
      decimals:agg.decimals,
      rawAmount:agg.raw.toString(),
      uiAmount:formatUnits(agg.raw,agg.decimals,agg.decimals),
      priceStatus:usdVal!==null?'priced':'unpriced',
      unitPriceMicro:unitPrice!==null?unitPrice.toString():null,
      usdValueMicro:usdVal!==null?usdVal.toString():null,
      accountCount:agg.count,
    })
  }

  // Sort: priced tokens by USD value descending, then unpriced tokens alphabetically
  holdings.sort((a,b)=>{
    if(a.priceStatus!==b.priceStatus)return a.priceStatus==='priced'?-1:1
    if(a.usdValueMicro&&b.usdValueMicro){
      const diff=BigInt(b.usdValueMicro)-BigInt(a.usdValueMicro)
      if(diff!==0n)return diff>0n?1:-1
    }
    return a.symbol.localeCompare(b.symbol)
  })

  let totalPricedUsdMicro=0n,pricedCount=0,unpricedCount=0
  for(const h of holdings){
    if(h.priceStatus==='priced'&&h.usdValueMicro!==null){
      totalPricedUsdMicro+=BigInt(h.usdValueMicro)
      pricedCount++
    }else{
      unpricedCount++
    }
  }

  return {
    address,
    slot,
    refreshedAt,
    totalPricedUsdMicro:totalPricedUsdMicro.toString(),
    pricedCount,
    unpricedCount,
    solLamports:solLamports.toString(),
    solUi:(Number(solLamports)/1e9).toFixed(4),
    usdcMicro:usdcMicro.toString(),
    usdcUi:(Number(usdcMicro)/1e6).toFixed(2),
    holdings,
  }
}

function extractParsedAccounts(
  rows:readonly {account:{data:unknown}}[],
  program:'spl-token'|'token-2022'
):RawTokenAccountInput[]{
  const out:RawTokenAccountInput[]=[]
  for(const row of rows){
    const info=(row.account.data as {parsed?:{info?:{mint?:string;tokenAmount?:{amount?:string;decimals?:number}}}}).parsed?.info
    const mint=info?.mint
    const amount=info?.tokenAmount?.amount
    const decimals=info?.tokenAmount?.decimals
    if(typeof mint!=='string'||typeof amount!=='string'||!/^\d+$/.test(amount)||typeof decimals!=='number'||!Number.isInteger(decimals)||decimals<0||decimals>255)throw Error('Incomplete token account data')
    const rawAmount=BigInt(amount)
    if(rawAmount>0n)out.push({mint,rawAmount,decimals,program})
  }
  return out
}

export async function readWalletPortfolio(
  conn:Connection,
  ownerAddress:string
):Promise<WalletPortfolioSnapshot>{
  const ownerKey=new PublicKey(ownerAddress)
  const [slot,lamports,splRes,t22Res]=await Promise.all([
    conn.getSlot('confirmed'),
    conn.getBalance(ownerKey,'confirmed'),
    conn.getParsedTokenAccountsByOwner(ownerKey,{programId:SPL_TOKEN_PROGRAM},'confirmed'),
    conn.getParsedTokenAccountsByOwner(ownerKey,{programId:TOKEN_2022_PROGRAM},'confirmed'),
  ])
  const tokenAccounts=[
    ...extractParsedAccounts(splRes.value,'spl-token'),
    ...extractParsedAccounts(t22Res.value,'token-2022'),
  ]
  // Only verified mint identities can enter the priced subtotal. A missing market
  // quote (including for a stablecoin) leaves the balance visible and unpriced.
  const ids=[...new Set(['So11111111111111111111111111111111111111112',...tokenAccounts.map(t=>t.mint).filter(m=>Object.hasOwn(KNOWN_MINTS,m))])]
  const pricesMicro:Record<string,bigint>={}
  if(process.env.HELIUS_RPC_URL){
    try{
      const response=await fetch(process.env.HELIUS_RPC_URL,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(4500),headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getAssetBatch',params:{ids,displayOptions:{showFungible:true}}})})
      const body=await response.json()
      if(response.ok&&Array.isArray(body.result))for(const asset of body.result){
        const quote=asset?.token_info?.price_info
        if(!ids.includes(asset?.id)||!['USD','USDC'].includes(quote?.currency))continue
        const micro=Math.round(quote.price_per_token*1e6)
        if(Number.isSafeInteger(micro)&&micro>0)pricesMicro[asset.id]=BigInt(micro)
      }
    }catch{/* Enrichment is optional. Keep the observed balances. */}
  }
  return buildWalletPortfolio({
    address:ownerKey.toBase58(),
    slot,
    refreshedAt:Date.now(),
    solLamports:BigInt(lamports),
    tokenAccounts,
    pricesMicro,
  })
}
