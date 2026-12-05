import {expect,it} from 'vitest'
import {INITIAL_WALLET_STATE,walletReducer} from './machine'

it('transitions cleanly through selecting, connecting, connected, and disconnect',()=>{
  let s=walletReducer(INITIAL_WALLET_STATE,{type:'OPEN_PICKER'})
  expect(s.phase).toBe('selecting')

  s=walletReducer(s,{type:'START_CONNECT',walletName:'Phantom',transport:'wallet-adapter',now:1000})
  expect(s).toEqual({phase:'connecting',walletName:'Phantom',transport:'wallet-adapter',startedAt:1000,relayed:false})

  s=walletReducer(s,{type:'CONNECTED',walletName:'Phantom',address:'Addr111',transport:'wallet-adapter',capability:'sign-transaction'})
  expect(s).toEqual({phase:'connected',walletName:'Phantom',address:'Addr111',transport:'wallet-adapter',capability:'sign-transaction'})

  // OPEN_PICKER while connected does not drop connected state
  expect(walletReducer(s,{type:'OPEN_PICKER'})).toEqual(s)

  s=walletReducer(s,{type:'DISCONNECT'})
  expect(s).toEqual({phase:'idle'})
})

it('handles cancellation, timeout, error, and error dismissal',()=>{
  let s=walletReducer(INITIAL_WALLET_STATE,{type:'START_CONNECT',walletName:'Solflare',transport:'mobile-deeplink',relayed:true,now:2000})
  s=walletReducer(s,{type:'CANCEL_CONNECT'})
  expect(s).toEqual({phase:'idle'})

  s=walletReducer(s,{type:'FAIL',code:'timeout',message:'Connection timed out.',recoverableViaInAppBrowser:true})
  expect(s).toEqual({phase:'error',code:'timeout',message:'Connection timed out.',recoverableViaInAppBrowser:true})

  s=walletReducer(s,{type:'CLEAR_ERROR'})
  expect(s).toEqual({phase:'idle'})
})
