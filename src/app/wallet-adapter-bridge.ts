import type {Adapter, SignerWalletAdapter} from '@solana/wallet-adapter-base'
import {PublicKey, type TransactionVersion, VersionedTransaction} from '@solana/web3.js'
import type {Wallet, WalletAccount} from '@wallet-standard/base'

export type WalletCapability = 'sign-transaction' | 'read-only' | 'none'

function isSignerAdapter(adapter:Adapter):adapter is SignerWalletAdapter{
  return 'signTransaction' in adapter && typeof (adapter as Partial<SignerWalletAdapter>).signTransaction==='function'
}

export function adapterSupportedVersions(adapter:Adapter):readonly TransactionVersion[]{
  if(!adapter.supportedTransactionVersions||adapter.supportedTransactionVersions.size===0){
    return ['legacy']
  }
  return Array.from(adapter.supportedTransactionVersions)
}

export function adapterCapability(adapter:Adapter|null,publicKey:PublicKey|null):WalletCapability{
  if(!adapter||!publicKey)return 'none'
  if(!isSignerAdapter(adapter))return 'read-only'
  const versions=adapterSupportedVersions(adapter)
  return versions.includes(0)?'sign-transaction':'read-only'
}

export function adapterToExecutionWallet(adapter:Adapter|null,publicKey:PublicKey|null):Wallet|null{
  if(!adapter||!publicKey||!isSignerAdapter(adapter))return null
  const supportedTransactionVersions=adapterSupportedVersions(adapter)
  const account:WalletAccount={
    address:publicKey.toBase58(),
    publicKey:publicKey.toBytes(),
    chains:['solana:mainnet'],
    features:['solana:signTransaction'],
  }
  const features:Record<string,unknown>={
    'solana:signTransaction':{
      version:'1.0.0',
      supportedTransactionVersions,
      async signTransaction({transaction}:{account:WalletAccount;chain:'solana:mainnet';transaction:Uint8Array}){
        const tx=VersionedTransaction.deserialize(transaction)
        const signed=await adapter.signTransaction(tx)
        return [{signedTransaction:signed.serialize()}]
      },
    },
  }
  return {
    version:'1.0.0',
    name:adapter.name,
    icon:adapter.icon as Wallet['icon'],
    chains:['solana:mainnet'],
    accounts:[account],
    features,
  }
}
