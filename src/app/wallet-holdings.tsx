'use client'
import {usd} from './chart'
import type {WalletPortfolioSnapshot} from '../product/wallet-portfolio'

export function WalletHoldings({
  owner,
  balances,
  balancesError,
  predictionCount,
  predictionError,
}:{
  owner:string
  balances?:WalletPortfolioSnapshot
  balancesError?:string
  predictionCount?:number
  predictionError?:string
}){
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Wallet holdings (read-only)</h2>
          <p className="subtle">
            Connected account: <code>{owner}</code>
            {balances?' · Refreshed '+new Date(balances.refreshedAt).toLocaleTimeString()+' (slot '+balances.slot+')':''}.
            {' '}Wallet tokens are shown separately from Phoenix collateral and Jupiter prediction positions.
          </p>
        </div>
        <span className="status-chip live">On-chain read-only</span>
      </div>
      {balancesError?(
        <p role="alert" className="warning">{balancesError}</p>
      ):!balances?(
        <p className="subtle">Loading wallet balances…</p>
      ):(
        <>
          <div className="wallet-balances">
            <div>
              <span>{balances.unpricedCount>0?'Estimated value of priced assets':'Estimated portfolio value'}</span>
              <b>{balances.unpricedCount&&!balances.pricedCount?'Unavailable':usd(balances.totalPricedUsdMicro)}</b>
            </div>
            <div>
              <span>SOL</span>
              <b>{balances.solUi} SOL</b>
            </div>
            <div>
              <span>USDC</span>
              <b>${balances.usdcUi}</b>
            </div>
            <div>
              <span>Prediction positions</span>
              <b>{predictionCount!==undefined?String(predictionCount):predictionError?'Unavailable':'Loading…'}</b>
            </div>
          </div>
          {balances.holdings.length>0&&(
            <p className="subtle price-meta">
              {balances.pricedCount>0
                ?('Pricing source: '+(balances.priceSource??'Verified market feed')+(balances.priceObservedAt?' · Observed '+new Date(balances.priceObservedAt).toLocaleTimeString():'')+(balances.unpricedCount>0?' · '+balances.unpricedCount+' unpriced token'+(balances.unpricedCount===1?'':'s')+' excluded from total.':'.'))
                :'Market pricing is temporarily unavailable. Observed on-chain balances are shown below without fabricated USD estimates.'}
            </p>
          )}
          {balances.holdings.length===0?(
            <p className="subtle">No fungible SOL or SPL/Token-2022 balances found in this wallet.</p>
          ):(
            <details open={balances.holdings.length<=6}>
              <summary>
                All wallet tokens ({balances.holdings.length} · {balances.pricedCount} priced{balances.unpricedCount?', '+balances.unpricedCount+' unpriced':''})
              </summary>
              <div className="holdings-list">
                {balances.holdings.map(h=>(
                  <div key={h.mint} className="holding-row">
                    <div className="holding-meta">
                      <strong>{h.symbol}</strong>{' '}
                      <small>
                        {h.name}
                        {h.program==='token-2022'?' · Token-2022':''}
                        {h.accountCount>1?' · '+h.accountCount+' accounts':''}
                      </small>
                      {h.mint!=='native:SOL'&&(
                        <details className="mint-details">
                          <summary>Mint address</summary>
                          <code>{h.mint}</code>
                        </details>
                      )}
                    </div>
                    <div className="holding-val">
                      <b>{h.uiAmount} {h.symbol}</b>
                      <small>{h.priceStatus==='priced'?usd(h.usdValueMicro):'Price unavailable'}</small>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  )
}
