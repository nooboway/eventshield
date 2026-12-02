import {expect,it} from 'vitest'
import {resizeTerminalHedge} from './resizing'
const fixture={status:'filled' as const,contractsMicro:10000000n,paidMicro:4990000n,feesMicro:10000n,targetBps:10000n,lossPerBtcMicro:1000000000n,lotScale:10000n,requestedLots:100n,remainingCollateralMicro:1100000n,recoveryReserveMicro:100000n,initialMarginPerBtcMicro:200000000n}
it('uses actual net payout and preserves closure reserve',()=>{
 expect(resizeTerminalHedge(fixture)).toEqual({lots:50n,margin:1000000n,coverageBps:10000n})
 expect(()=>resizeTerminalHedge({...fixture,remainingCollateralMicro:1099999n})).toThrow('reserve')
})
it('blocks outstanding keeper orders and refuses to expand authorized size',()=>{
 expect(()=>resizeTerminalHedge({...fixture,status:'partiallyfilled'})).toThrow('terminal')
 expect(()=>resizeTerminalHedge({...fixture,requestedLots:49n})).toThrow('lot range')
})
