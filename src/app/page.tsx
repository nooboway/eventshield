'use client'

import { useEffect, useState } from 'react'
import { getWallets } from '@wallet-standard/app'
import { walletBrowserUrl, type WalletName } from './wallet-link'

type Wallet = ReturnType<ReturnType<typeof getWallets>['get']>[number]
type Account = { address: string }
type Connect = { connect(): Promise<{ accounts: readonly Account[] }> }
type Disconnect = { disconnect(): Promise<void> }
type Events = { on(event: 'change', listener: (change: { accounts?: readonly Account[] }) => void): () => void }

export default function Page() {
  const [wallets, setWallets] = useState<readonly Wallet[]>([])
  const [mobile, setMobile] = useState(false)
  const [active, setActive] = useState<Wallet | null>(null)
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const registry = getWallets()
    const refresh = () => setWallets(registry.get())
    refresh()
    setMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    const offRegister = registry.on('register', refresh)
    const offUnregister = registry.on('unregister', refresh)
    return () => { offRegister(); offUnregister() }
  }, [])

  useEffect(() => {
    if (!active) return
    const events = active.features['standard:events'] as Events | undefined
    return events?.on('change', ({ accounts }) => {
      if (!accounts) return
      setAddress(accounts[0]?.address ?? '')
      if (!accounts.length) setActive(null)
    })
  }, [active])

  async function connect(name: WalletName, wallet?: Wallet) {
    setMessage('')
    if (!wallet) {
      if (mobile) window.location.assign(walletBrowserUrl(name, new URL(window.location.href)))
      else setMessage('Enable the ' + name + ' extension in this browser, then try again.')
      return
    }
    setBusy(true)
    try {
      const feature = wallet.features['standard:connect'] as Connect
      const { accounts } = await feature.connect()
      if (!accounts[0]) throw Error('The wallet did not share an account.')
      setAddress(accounts[0].address)
      setActive(wallet)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Connection was cancelled.')
    } finally { setBusy(false) }
  }

  async function disconnect() {
    if (!active) return
    setBusy(true)
    setMessage('')
    try {
      const feature = active.features['standard:disconnect'] as Disconnect | undefined
      await feature?.disconnect()
      setActive(null)
      setAddress('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not disconnect. Please try again.')
    } finally { setBusy(false) }
  }

  return <main>
    <h1>EventShield</h1>
    <p>Day 1 wallet connectivity</p>
    {active ? <>
      <p role="status">Connected to {active.name}<br/><code style={{ overflowWrap: 'anywhere' }}>{address}</code></p>
      <button disabled={busy} onClick={disconnect}>Disconnect</button>
    </> : <>
      {(['Phantom', 'Solflare'] as const).map(name => {
        const wallet = wallets.find(w => w.name.toLowerCase() === name.toLowerCase() &&
          w.chains.includes('solana:mainnet') && !!w.features['standard:connect'])
        return <button key={name} disabled={busy} onClick={() => connect(name, wallet)}>
          {mobile && !wallet ? 'Open in ' : 'Connect '}{name}
        </button>
      })}
      <p role="status">{busy ? 'Connecting…' : 'Disconnected'}</p>
    </>}
    {message && <p role="alert">{message}</p>}
  </main>
}
