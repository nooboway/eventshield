import { createPhoenixClient, symbol, type Authority, Side, MarginType, OrderFlags } from '@ellipsis-labs/rise'
import { PublicKey } from '@solana/web3.js'
import type { PerpPosition } from '../domain/types'

export function direction(lots: bigint): PerpPosition['direction'] {
  return lots > 0n ? 'long' : lots < 0n ? 'short' : 'flat'
}
export function phoenix() {
  const c = createPhoenixClient({ws:false})
  const authority = (s:string) => new PublicKey(s).toBase58() as Authority
  return {
    snapshot: () => c.api.exchange().getSnapshot(),
    markets: () => c.api.markets().getMarkets(),
    book: (s:string) => c.api.orderbook().getOrderbook(s),
    trader: (s:string) => c.api.traders().getTraderStateSnapshot(s),
    register: (s:string) => c.ixs.buildRegisterTrader({authority:authority(s),marginType:MarginType.Cross}),
    deposit: (owner:string,amount:bigint)=>c.ixs.buildDepositIxs({authority:authority(owner),amount}),
    withdraw: (owner:string,amount:bigint)=>c.ixs.buildWithdrawIxs({authority:authority(owner),amount}),
    async order(owner:string, market:string, baseUnits:string, side:Side, reduceOnly:boolean) {
      const sym = symbol(market)
      const orderPacket = await c.orderPackets.buildMarketOrderPacket({symbol:sym,baseUnits,side,
        orderFlags: reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None})
      return c.ixs.buildPlaceMarketOrder({authority:authority(owner),symbol:sym,orderPacket})
    }
  }
}


