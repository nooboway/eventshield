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
  priceSource?:string|null
  priceObservedAt?:number|null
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
  priceSource?:string|null
  priceObservedAt?:number|null
}):WalletPortfolioSnapshot{
  const {address,slot,refreshedAt,solLamports,tokenAccounts,pricesMicro,priceSource=null,priceObservedAt=null}=params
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
    priceSource:pricedCount>0?priceSource:null,
    priceObservedAt:pricedCount>0?(priceObservedAt??refreshedAt):null,
    solLamports:solLamports.toString(),
    solUi:(Number(solLamports)/1e9).toFixed(4),
    usdcMicro:usdcMicro.toString(),
    usdcUi:(Number(usdcMicro)/1e6).toFixed(2),
    holdings,
  }
}

export function parseUsdToMicro(value:unknown):bigint|null{
  if(typeof value!=='number'||!Number.isFinite(value)||value<=0)return null
  const micro=Math.round(value*1e6)
  if(!Number.isSafeInteger(micro)||micro<=0)return null
  return BigInt(micro)
}

export function parseHeliusDasPrices(body:unknown,allowedIds:readonly string[]):Record<string,bigint>{
  const out:Record<string,bigint>={}
  const result=(body as {result?:unknown})?.result
  if(!Array.isArray(result))return out
  const allowed=new Set(allowedIds)
  for(const asset of result){
    const id=(asset as {id?:unknown})?.id
    const quote=(asset as {token_info?:{price_info?:{price_per_token?:unknown;currency?:unknown}}})?.token_info?.price_info
    if(typeof id!=='string'||!allowed.has(id))continue
    if(quote?.currency!=='USD'&&quote?.currency!=='USDC')continue
    const micro=parseUsdToMicro(quote?.price_per_token)
    if(micro!==null)out[id]=micro
  }
  return out
}

export function parseJupiterV3Prices(body:unknown,allowedIds:readonly string[]):Record<string,bigint>{
  const out:Record<string,bigint>={}
  if(!body||typeof body!=='object'||Array.isArray(body))return out
  const map=body as Record<string,{usdPrice?:unknown}>
  for(const id of allowedIds){
    const micro=parseUsdToMicro(map[id]?.usdPrice)
    if(micro!==null)out[id]=micro
  }
  return out
}

function heliusDasEndpoints():string[]{
  const urls:string[]=[]
  const primary=process.env.HELIUS_RPC_URL?.trim()
  if(primary)urls.push(primary)
  const sponsored=process.env.SPONSORED_RPC_URL?.trim()
  if(sponsored&&!urls.includes(sponsored)){
    try{
      if(new URL(sponsored).hostname.includes('helius'))urls.push(sponsored)
    }catch{}
  }
  return urls
}

async function fetchVerifiedMintPrices(ids:readonly string[]):Promise<{
  pricesMicro:Record<string,bigint>
  priceSource:string|null
  priceObservedAt:number|null
}>{
  const pricesMicro:Record<string,bigint>={}
  const sources:string[]=[]
  if(!ids.length)return {pricesMicro,priceSource:null,priceObservedAt:null}

  // 1. Primary: Helius DAS getAssetBatch (verified mints + explicit USD/USDC currency check)
  for(const endpoint of heliusDasEndpoints()){
    try{
      const response=await fetch(endpoint,{
        method:'POST',
        cache:'no-store',
        signal:AbortSignal.timeout(4500),
        headers:{'content-type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getAssetBatch',params:{ids,displayOptions:{showFungible:true}}}),
      })
      if(!response.ok)continue
      const body=await response.json()
      const parsed=parseHeliusDasPrices(body,ids)
      const count=Object.keys(parsed).length
      if(count>0){
        Object.assign(pricesMicro,parsed)
        if(!sources.includes('Helius DAS'))sources.push('Helius DAS')
        break
      }
    }catch{/* Continue to trusted mint-based fallback */}
  }

  // 2. Fallback: Jupiter Price API V3 for any verified mint still missing a quote
  const missing=ids.filter(id=>!(id in pricesMicro))
  if(missing.length>0){
    const jupKey=process.env.JUPITER_API_KEY?.trim()
    const jupEndpoints:[string,Record<string,string>][]=jupKey
      ?[
        ['https://api.jup.ag/price/v3?ids='+encodeURIComponent(missing.join(',')),{'x-api-key':jupKey}],
        ['https://lite-api.jup.ag/price/v3?ids='+encodeURIComponent(missing.join(',')),{}],
      ]
      :[
        ['https://lite-api.jup.ag/price/v3?ids='+encodeURIComponent(missing.join(',')),{}],
      ]
    for(const [url,headers] of jupEndpoints){
      try{
        const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(4500),headers})
        if(!response.ok)continue
        const body=await response.json()
        const parsed=parseJupiterV3Prices(body,missing)
        if(Object.keys(parsed).length>0){
          Object.assign(pricesMicro,parsed)
          if(!sources.includes('Jupiter Price API V3'))sources.push('Jupiter Price API V3')
          break
        }
      }catch{/* Keep observed balances honestly unpriced if unavailable */}
    }
  }

  return {
    pricesMicro,
    priceSource:sources.length?sources.join(' + '):null,
    priceObservedAt:sources.length?Date.now():null,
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
  const {pricesMicro,priceSource,priceObservedAt}=await fetchVerifiedMintPrices(ids)
  return buildWalletPortfolio({
    address:ownerKey.toBase58(),
    slot,
    refreshedAt:Date.now(),
    solLamports:BigInt(lamports),
    tokenAccounts,
    pricesMicro,
    priceSource,
    priceObservedAt,
  })
}
