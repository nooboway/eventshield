import {afterEach,expect,it,vi} from 'vitest'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import {connectUrl,consumeReturn} from './wallet-return'
function fixture(name:'Phantom'|'Solflare'){
 const store=new Map<string,string>()
 vi.stubGlobal('localStorage',{setItem:(k:string,v:string)=>store.set(k,v),getItem:(k:string)=>store.get(k)??null,removeItem:(k:string)=>store.delete(k)})
 vi.stubGlobal('location',new URL('https://fixture.example/#activity'))
 vi.stubGlobal('history',{replaceState:vi.fn()})
 const link=new URL(connectUrl(name)),callback=new URL(link.searchParams.get('redirect_link')!)
 const wallet=nacl.box.keyPair(),nonce=nacl.randomBytes(24),address=bs58.encode(nacl.randomBytes(32))
 const data=nacl.box(new TextEncoder().encode(JSON.stringify({public_key:address,session:'fixture'})),nonce,bs58.decode(link.searchParams.get('dapp_encryption_public_key')!),wallet.secretKey)
 callback.searchParams.set(name.toLowerCase()+'_encryption_public_key',bs58.encode(wallet.publicKey));callback.searchParams.set('nonce',bs58.encode(nonce));callback.searchParams.set('data',bs58.encode(data))
 vi.stubGlobal('location',callback)
 return {address,callback,link,store}
}
afterEach(()=>vi.unstubAllGlobals())
it.each(['Phantom','Solflare'] as const)('consumes a %s encrypted account callback once',name=>{
 const {link,store,address}=fixture(name)
 expect(link.pathname).toBe('/ul/v1/connect')
 expect(consumeReturn()).toEqual({name,address})
 expect(store.size).toBe(0)
 expect(()=>consumeReturn()).toThrow('expired')
})
it('rejects a tampered payload, unrelated callback and cancellation',()=>{
 let f=fixture('Solflare');f.callback.searchParams.set('wallet_return','other')
 expect(()=>consumeReturn()).toThrow('expired')
 f=fixture('Phantom');f.callback.searchParams.set('data','1111')
 expect(()=>consumeReturn()).toThrow('verify')
 f=fixture('Solflare');f.callback.searchParams.set('errorCode','4001')
 expect(()=>consumeReturn()).toThrow('cancelled')
})
