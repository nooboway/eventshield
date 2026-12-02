import { expect, it } from 'vitest'
import { walletBrowserUrl } from './wallet-link'

it.each([['Phantom', 'https://phantom.com/ul/browse/'], ['Solflare', 'https://solflare.com/ul/v1/browse/']] as const)(
  'opens the same page inside %s', (wallet, prefix) => {
    const page = new URL('https://eventshield.example/test?pair=BTC&side=long#position')
    const link = new URL(walletBrowserUrl(wallet, page))
    expect(link.href.startsWith(prefix)).toBe(true)
    expect(decodeURIComponent(link.origin.concat(link.pathname).slice(prefix.length))).toBe(page.href)
    expect(link.searchParams.get('ref')).toBe(page.origin)
  })

