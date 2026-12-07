import {expect,it} from 'vitest'
import {buildWalletPortfolio,parseHeliusDasPrices,parseJupiterV3Prices} from './wallet-portfolio'

it('handles empty wallets cleanly with zero balances and zero holdings',()=>{
  const snap=buildWalletPortfolio({
    address:'5TxK11111111111111111111111111111111111tDtK',
    slot:478000000,
    refreshedAt:1796500000000,
    solLamports:0n,
    tokenAccounts:[],
    pricesMicro:{'So11111111111111111111111111111111111111112':70_000000n,'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v':1_000000n},
  })
  expect(snap.holdings).toEqual([])
  expect(snap.totalPricedUsdMicro).toBe('0')
  expect(snap.pricedCount).toBe(0)
  expect(snap.unpricedCount).toBe(0)
  expect(snap.solUi).toBe('0.0000')
  expect(snap.usdcUi).toBe('0.00')
})

it('aggregates multiple SPL/Token-2022 accounts per mint, prices known assets, and labels unpriced tokens honestly',()=>{
  const snap=buildWalletPortfolio({
    address:'4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a',
    slot:478000001,
    refreshedAt:1796500001000,
    solLamports:129_122_533n, // ~0.1291 SOL
    tokenAccounts:[
      // Two separate USDC accounts should aggregate without double-counting
      {mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',rawAmount:6_000_000n,decimals:6,program:'spl-token'},
      {mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',rawAmount:4_111_997n,decimals:6,program:'spl-token'},
      // Zero-balance dust account should be ignored
      {mint:'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',rawAmount:0n,decimals:6,program:'spl-token'},
      // Unpriced Token-2022 token
      {mint:'UnknownMint11111111111111111111111111111111',rawAmount:250_000_000n,decimals:6,program:'token-2022'},
    ],
    pricesMicro:{'So11111111111111111111111111111111111111112':70_000000n,'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v':1_000000n},
  })

  expect(snap.usdcUi).toBe('10.11')
  expect(snap.solUi).toBe('0.1291')
  expect(snap.pricedCount).toBe(2) // USDC + SOL
  expect(snap.unpricedCount).toBe(1) // UnknownMint
  expect(snap.holdings[0].symbol).toBe('USDC')
  expect(snap.holdings[0].accountCount).toBe(2)
  expect(snap.holdings[0].usdValueMicro).toBe('10111997')
  expect(snap.holdings[1].symbol).toBe('SOL')
  expect(snap.holdings[2].priceStatus).toBe('unpriced')
  expect(snap.holdings[2].usdValueMicro).toBeNull()
  expect(snap.holdings[2].program).toBe('token-2022')
  // Total priced USD = $10.111997 + ~$9.038577 = ~$19.150574
  expect(BigInt(snap.totalPricedUsdMicro)).toBe(10111997n+(129_122_533n*70_000000n)/1_000_000_000n)
})

it('values only verified mints and uses an observed USDT price even below peg',()=>{
 const mint='Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
 const params={address:'fixture',slot:1,refreshedAt:1,solLamports:0n,tokenAccounts:[
  {mint,rawAmount:30506000n,decimals:6,program:'spl-token' as const},
  {mint:'lookalike',rawAmount:1000000000000000001n,decimals:9,program:'token-2022' as const}
 ]}
 const snapshot=buildWalletPortfolio({...params,pricesMicro:{[mint]:999000n,lookalike:1000000n}})
 expect(snapshot.totalPricedUsdMicro).toBe('30475494')
 expect(snapshot.holdings.map(h=>h.uiAmount)).toEqual(['30.506','1000000000.000000001'])
 expect(snapshot.unpricedCount).toBe(1)
 expect(buildWalletPortfolio({...params,pricesMicro:{}}).pricedCount).toBe(0)
})

it('parses valid Helius DAS and Jupiter V3 prices while rejecting invalid, zero, negative, non-finite, and wrong-currency quotes',()=>{
  const SOL='So11111111111111111111111111111111111111112'
  const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  const USDT='Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
  const allowed=[SOL,USDC,USDT]

  const helius=parseHeliusDasPrices({
    result:[
      {id:SOL,token_info:{price_info:{price_per_token:61.47251,currency:'USDC'}}},
      {id:USDC,token_info:{price_info:{price_per_token:0.999853,currency:'USD'}}},
      {id:USDT,token_info:{price_info:{price_per_token:0.99923,currency:'EUR'}}}, // wrong currency -> rejected
      {id:'UnlistedMint',token_info:{price_info:{price_per_token:10,currency:'USD'}}}, // not in allowed -> rejected
    ],
  },allowed)
  expect(helius[SOL]).toBe(61_472_510n)
  expect(helius[USDC]).toBe(999_853n)
  expect(helius[USDT]).toBeUndefined()

  const jup=parseJupiterV3Prices({
    [SOL]:{usdPrice:61.47},
    [USDC]:{usdPrice:0}, // zero -> rejected
    [USDT]:{usdPrice:0.999107},
    BadNeg:{usdPrice:-5},
    BadNaN:{usdPrice:Number.NaN},
  },allowed)
  expect(jup[SOL]).toBe(61_470_000n)
  expect(jup[USDC]).toBeUndefined()
  expect(jup[USDT]).toBe(999_107n)

  const snap=buildWalletPortfolio({
    address:'4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a',
    slot:478596083,
    refreshedAt:1796643500000,
    solLamports:129_122_533n,
    tokenAccounts:[
      {mint:USDC,rawAmount:10_111_997n,decimals:6,program:'spl-token'},
      {mint:USDT,rawAmount:30_506_000n,decimals:6,program:'spl-token'},
    ],
    pricesMicro:{[SOL]:helius[SOL],[USDC]:helius[USDC],[USDT]:jup[USDT]},
    priceSource:'Helius DAS + Jupiter Price API V3',
    priceObservedAt:1796643500000,
  })
  expect(snap.pricedCount).toBe(3)
  expect(snap.unpricedCount).toBe(0)
  expect(snap.priceSource).toBe('Helius DAS + Jupiter Price API V3')
  // ~7.937 + 10.110 + 30.479 = ~$48.526
  expect(BigInt(snap.totalPricedUsdMicro)).toBeGreaterThan(48_000_000n)
  expect(BigInt(snap.totalPricedUsdMicro)).toBeLessThan(49_000_000n)
})
