import {readFileSync} from 'node:fs'
import {it,expect} from 'vitest'
import {portfolio} from './portfolio'
it('keeps each historical subaccount margin attached once, and missing market metadata unknown',()=>{
 const raw=JSON.parse(readFileSync('docs/evidence/public-trader.json','utf8'))
 const result=portfolio(raw,new Map([['AAPL',{exponent:2,reference:352450000n}]]))
 expect(result.length).toBeGreaterThan(1)
 expect(result[0].withdrawable?.ui).toBe('58.525661')
 expect(result[0].positions.find(x=>x.source.symbol==='AAPL')?.normalized?.lots).toBe(-11n)
 expect(result[0].positions.find(x=>x.source.symbol==='AAVE')?.normalized).toBe(null)
})
