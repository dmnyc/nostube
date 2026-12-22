/**
 * Detects the runtime browser and NIP-07 signer environment so login flows
 * adapt to what the user is actually running (e.g. Amethyst's built-in NIP-07
 * bridge, a mobile NIP-07 browser extension such as Nostr Build Shack, or a
 * desktop browser extension).
 */

const KNOWN_CLIENTS: ReadonlyArray<{ pattern: RegExp; name: string }> = [
  { pattern: /\bamethyst\b/i, name: 'Amethyst' },
  { pattern: /\bprimal\b/i, name: 'Primal' },
  { pattern: /\bdamus\b/i, name: 'Damus' },
  { pattern: /\bnostur\b/i, name: 'Nostur' },
  { pattern: /\byakihonne\b/i, name: 'YakiHonne' },
  { pattern: /\bnostore\b/i, name: 'Nostore' },
  { pattern: /\bcoracle\b/i, name: 'Coracle' },
  { pattern: /\bfreefrom\b/i, name: 'FreeFrom' },
  { pattern: /\bspring\b/i, name: 'Spring' },
]

export interface SignerWindowLike {
  nostr?: unknown
  __amethystBrowserExtras?: unknown
  __nappletNip07?: unknown
  __nappletDirectBridge?: unknown
  __nappletShimInstalled?: unknown
  napplet?: unknown
  innerWidth?: number
  matchMedia?: (query: string) => { matches: boolean }
}

export interface SignerNavigatorLike {
  userAgent?: string
}

export interface SignerEnvironment {
  /** Whether a usable NIP-07 `window.nostr` signer (`getPublicKey` + `signEvent`) is present. */
  hasNip07: boolean
  /** Running inside Amethyst's in-app browser (Android, iOS, or Desktop). */
  isAmethyst: boolean
  /** Running inside a NIP-5D napplet host exposing the napplet bridge flags. */
  isNappletHost: boolean
  /** Running inside an embedded mobile WebView or Nostr client shell. */
  isWebView: boolean
  /** Running on a phone/tablet browser or coarse-pointer narrow viewport. */
  isMobile: boolean
  /** Running inside an in-client Nostr browser rather than a standalone browser. */
  isInClientBrowser: boolean
  /** Detected Nostr client host name (e.g. `"Amethyst"`), or `null` when unknown. */
  clientName: string | null
  /** Prefer remote signer deep link by default (mobile standalone browser with no NIP-07 yet). */
  preferRemoteSigner: boolean
  /** Lead with a single one-tap built-in signer CTA and tuck alternative signers away. */
  collapseAlternativeSigners: boolean
}

/**
 * Probe for the NIP-07 minimum contract (`getPublicKey` + `signEvent`).
 * A bare truthy `window.nostr` can false-positive on some mobile browsers (e.g. iOS Chrome).
 */
export function hasNip07Signer(
  win: SignerWindowLike | undefined = typeof window !== 'undefined'
    ? (window as unknown as SignerWindowLike)
    : undefined
): boolean {
  const nostr = win?.nostr
  if (!nostr || typeof nostr !== 'object') return false
  const candidate = nostr as { getPublicKey?: unknown; signEvent?: unknown }
  return typeof candidate.getPublicKey === 'function' && typeof candidate.signEvent === 'function'
}

export function detectSignerEnvironment(
  win: SignerWindowLike | undefined = typeof window !== 'undefined'
    ? (window as unknown as SignerWindowLike)
    : undefined,
  nav: SignerNavigatorLike | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): SignerEnvironment {
  const ua = String(nav?.userAgent ?? '')
  const hasNip07 = hasNip07Signer(win)

  // Amethyst's in-app browser injects `window.__amethystBrowserExtras = true`
  // alongside `window.__nappletNip07` / `__nappletDirectBridge` at document start.
  const isAmethyst = Boolean(win?.__amethystBrowserExtras) || /\bamethyst\b/i.test(ua)
  const isNappletHost = Boolean(
    win?.__nappletNip07 || win?.__nappletDirectBridge || win?.__nappletShimInstalled || win?.napplet
  )

  let clientName: string | null = isAmethyst ? 'Amethyst' : null
  if (!clientName) {
    for (const entry of KNOWN_CLIENTS) {
      if (entry.pattern.test(ua)) {
        clientName = entry.name
        break
      }
    }
  }

  const isAndroidWebView =
    /Android/i.test(ua) && (/;\s*wv\)/i.test(ua) || /\bVersion\/\d+\.\d+\s+Chrome\//i.test(ua))
  const isIosWebView =
    /(iPhone|iPod|iPad)/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua)
  const isWebView = isAmethyst || isNappletHost || isAndroidWebView || isIosWebView

  const coarsePointer = Boolean(
    win?.matchMedia?.('(pointer: coarse)')?.matches && (win?.innerWidth ?? 9999) < 900
  )
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || coarsePointer

  const isInClientBrowser = Boolean(isAmethyst || isNappletHost || clientName || isWebView)

  return {
    hasNip07,
    isAmethyst,
    isNappletHost,
    isWebView,
    isMobile,
    isInClientBrowser,
    clientName,
    preferRemoteSigner: Boolean(isMobile && !hasNip07 && !isInClientBrowser),
    collapseAlternativeSigners: Boolean(isInClientBrowser && hasNip07),
  }
}
