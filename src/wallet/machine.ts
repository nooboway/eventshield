import type {WalletCapability} from '../app/wallet-adapter-bridge'

export type WalletTransport = 'wallet-adapter' | 'mobile-deeplink'

export type WalletErrorCode =
  | 'cancelled'
  | 'timeout'
  | 'cross_browser_context'
  | 'expired'
  | 'replayed'
  | 'account_mismatch'
  | 'not_ready'
  | 'unknown'

export type WalletMachineState =
  | {phase:'idle'}
  | {phase:'selecting'}
  | {phase:'connecting';walletName:string;transport:WalletTransport;startedAt:number;relayed:boolean}
  | {phase:'connected';walletName:string;address:string;transport:WalletTransport;capability:WalletCapability}
  | {phase:'error';code:WalletErrorCode;message:string;recoverableViaInAppBrowser:boolean}

export type WalletMachineAction =
  | {type:'OPEN_PICKER'}
  | {type:'CLOSE_PICKER'}
  | {type:'START_CONNECT';walletName:string;transport:WalletTransport;relayed?:boolean;now?:number}
  | {type:'CONNECTED';walletName:string;address:string;transport:WalletTransport;capability:WalletCapability}
  | {type:'CANCEL_CONNECT'}
  | {type:'DISCONNECT'}
  | {type:'FAIL';code:WalletErrorCode;message:string;recoverableViaInAppBrowser?:boolean}
  | {type:'CLEAR_ERROR'}

export const INITIAL_WALLET_STATE:WalletMachineState={phase:'idle'}

export function walletReducer(state:WalletMachineState,action:WalletMachineAction):WalletMachineState{
  switch(action.type){
    case 'OPEN_PICKER':
      if(state.phase==='connected')return state
      return {phase:'selecting'}
    case 'CLOSE_PICKER':
      return state.phase==='selecting'?{phase:'idle'}:state
    case 'START_CONNECT':
      return {
        phase:'connecting',
        walletName:action.walletName,
        transport:action.transport,
        startedAt:action.now??Date.now(),
        relayed:Boolean(action.relayed),
      }
    case 'CONNECTED':
      return {
        phase:'connected',
        walletName:action.walletName,
        address:action.address,
        transport:action.transport,
        capability:action.capability,
      }
    case 'CANCEL_CONNECT':
      return state.phase==='connecting'?{phase:'idle'}:state
    case 'DISCONNECT':
      return {phase:'idle'}
    case 'FAIL':
      return {
        phase:'error',
        code:action.code,
        message:action.message,
        recoverableViaInAppBrowser:Boolean(action.recoverableViaInAppBrowser),
      }
    case 'CLEAR_ERROR':
      return state.phase==='error'?{phase:'idle'}:state
  }
}
