export type WalletName = 'Phantom' | 'Solflare'

export function walletBrowserUrl(name: WalletName, page: URL) {
  const base = name === 'Phantom' ? 'https://phantom.com/ul/browse/' : 'https://solflare.com/ul/v1/browse/'
  const destination = new URL(base + encodeURIComponent(page.href))
  destination.searchParams.set('ref', page.origin)
  return destination.href
}

