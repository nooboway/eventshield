export interface ResizingInput{
 status:'created'|'partiallyfilled'|'filled'|'failed';contractsMicro:bigint;paidMicro:bigint;feesMicro:bigint;
 targetBps:bigint;lossPerBtcMicro:bigint;lotScale:bigint;requestedLots:bigint;
 remainingCollateralMicro:bigint;recoveryReserveMicro:bigint;initialMarginPerBtcMicro:bigint
}
export function resizeTerminalHedge(input:ResizingInput){
 const i=input
 if(i.status!=='filled')throw Error('Keeper fill is not terminal and successful')
 if(i.contractsMicro<=0n||i.paidMicro<=0n||i.feesMicro<0n||i.targetBps<=0n||i.lossPerBtcMicro<=0n||i.lotScale<=0n||i.requestedLots<=0n||i.initialMarginPerBtcMicro<=0n||i.recoveryReserveMicro<0n)throw Error('Missing verified sizing inputs')
 const gain=i.contractsMicro-i.paidMicro-i.feesMicro
 const denominator=i.lossPerBtcMicro*i.targetBps
 const lots=gain*i.lotScale*10000n/denominator
 if(lots<1n||lots>i.requestedLots)throw Error('Hedge cannot be matched to approved lot range')
 const margin=(lots*i.initialMarginPerBtcMicro+i.lotScale-1n)/i.lotScale
 if(margin+i.recoveryReserveMicro>i.remainingCollateralMicro)throw Error('Insufficient collateral after recovery reserve')
 return {lots,margin,coverageBps:gain*i.lotScale*10000n/(lots*i.lossPerBtcMicro)}
}
