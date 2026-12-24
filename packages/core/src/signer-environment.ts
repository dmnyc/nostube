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

/**
 * Extensions built on the nos2x provider set no marker, but the source of their `window.nostr._call`
 * holds the tag they put on their messages, such as `ext: 'nos2x'` or `[nos2x:`.
 */
const NOS2X_STYLE_EXTENSIONS: Readonly<Record<string, string>> = {
  nos2x: 'nos2x',
  'nos2x-fox': 'nos2x-fox',
  frost2x: 'frost2x',
  horse: 'horse',
  'aka-profiles': 'AKA Profiles',
  nostrconnect: 'Nostr Connect',
}

const NOS2X_STYLE_TAG = new RegExp(
  `(?:\\[|\\bext:\\s*["'\`])(${Object.keys(NOS2X_STYLE_EXTENSIONS).join('|')})[:"'\`]`
)

export interface SignerWindowLike {
  nostr?: unknown
  webln?: unknown
  alby?: unknown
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
  /** iOS Safari only: launched from the home screen. */
  standalone?: boolean
}

export interface Nip07Capabilities {
  /** Core NIP-07 login & event signing (`getPublicKey` + `signEvent`). */
  nip07: boolean
  /** NIP-44 encryption/decryption (used for private playlists, drafts, and private relays). */
  nip44: boolean
  /** NIP-04 encryption/decryption (used for encrypted DVM transcode jobs). */
  nip04: boolean
  /** Optional NIP-07 `getRelays()` method. */
  getRelays: boolean
}

export interface SignerEnvironment {
  /** Whether a usable NIP-07 `window.nostr` signer (`getPublicKey` + `signEvent`) is present. */
  hasNip07: boolean
  /** Whether `window.nostr` exists as an object, even if required NIP-07 methods are missing. */
  hasWindowNostr: boolean
  /** Detailed NIP-07 / NIP-44 / NIP-04 capability check for the detected `window.nostr` provider. */
  capabilities: Nip07Capabilities
  /**
   * Auto-detected signing extension or in-client provider name (e.g. `"Sidecar"`, `"Alby"`,
   * `"Amethyst"`), or `null` when the extension does not expose an identifying marker
   * (such as generic NIP-07 extensions or Safari extensions like Nostr Build Shack).
   */
  extensionName: string | null
  /** Running in standalone Safari (iOS, iPadOS, or macOS), excluding embedded WebViews. */
  isSafari: boolean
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

interface NostrProviderCandidate {
  getPublicKey?: unknown
  signEvent?: unknown
  getRelays?: unknown
  signSchnorr?: unknown
  on?: unknown
  nip04?: { encrypt?: unknown; decrypt?: unknown } | null
  nip44?: { encrypt?: unknown; decrypt?: unknown } | null
  isSidecar?: unknown
  isCoaster?: unknown
  isAlby?: unknown
  _call?: unknown
  isNostore?: unknown
  isNostrBuildShack?: unknown
  providerName?: unknown
  name?: unknown
}

function getNostrCandidate(win: SignerWindowLike | undefined): NostrProviderCandidate | null {
  const nostr = win?.nostr
  if (!nostr || typeof nostr !== 'object') return null
  return nostr as NostrProviderCandidate
}

/** Reads the source of `_call` without calling it, so the extension never prompts. */
function detectNos2xStyleName(candidate: NostrProviderCandidate): string | null {
  if (typeof candidate._call !== 'function') return null
  const tag = NOS2X_STYLE_TAG.exec(Function.prototype.toString.call(candidate._call))?.[1]
  return tag ? NOS2X_STYLE_EXTENSIONS[tag] : null
}

function sanitizeProviderName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 40 || /[<>]/.test(trimmed)) return null
  return trimmed
}

/**
 * Inspects `window.nostr` for NIP-07 core methods and optional NIP-44 / NIP-04 / `getRelays`
 * capabilities so Nostube can verify compatibility without triggering a permission prompt.
 */
export function getNip07Capabilities(
  win: SignerWindowLike | undefined = typeof window !== 'undefined'
    ? (window as unknown as SignerWindowLike)
    : undefined
): Nip07Capabilities {
  const candidate = getNostrCandidate(win)
  if (!candidate) {
    return { nip07: false, nip44: false, nip04: false, getRelays: false }
  }

  const nip07 =
    typeof candidate.getPublicKey === 'function' && typeof candidate.signEvent === 'function'
  const nip44 = Boolean(
    candidate.nip44 &&
    typeof candidate.nip44 === 'object' &&
    typeof candidate.nip44.encrypt === 'function' &&
    typeof candidate.nip44.decrypt === 'function'
  )
  const nip04 = Boolean(
    candidate.nip04 &&
    typeof candidate.nip04 === 'object' &&
    typeof candidate.nip04.encrypt === 'function' &&
    typeof candidate.nip04.decrypt === 'function'
  )
  const getRelays = typeof candidate.getRelays === 'function'

  return { nip07, nip44, nip04, getRelays }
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
  return getNip07Capabilities(win).nip07
}

/**
 * Best-effort identification of the active NIP-07 signing extension without triggering any
 * extension prompts. Only returns a specific provider name when a reliable marker is present;
 * returns `null` for generic NIP-07 extensions (e.g. Nostr Build Shack, Nostash).
 */
export function detectExtensionName(
  win: SignerWindowLike | undefined = typeof window !== 'undefined'
    ? (window as unknown as SignerWindowLike)
    : undefined,
  clientName: string | null = null
): string | null {
  const candidate = getNostrCandidate(win)
  if (!candidate) return null

  if (clientName) return clientName

  if (candidate.isSidecar === true) return 'Sidecar'
  if (candidate.isCoaster === true) return 'Coaster'
  if (candidate.isAlby === true) return 'Alby'
  if (candidate.isNostore === true) return 'Nostore'
  if (candidate.isNostrBuildShack === true) return 'Nostr Build Shack'

  const explicitName =
    sanitizeProviderName(candidate.providerName) ?? sanitizeProviderName(candidate.name)
  if (explicitName) return explicitName

  const hasNip07 =
    typeof candidate.getPublicKey === 'function' && typeof candidate.signEvent === 'function'
  if (!hasNip07) return null

  const nos2xStyleName = detectNos2xStyleName(candidate)
  if (nos2xStyleName) return nos2xStyleName

  // Alby injects `window.alby` alongside Alby-specific `signSchnorr` and `on` methods on `window.nostr`.
  // Checking `window.nostr` methods prevents mislabeling when another extension overrode `window.nostr`.
  if (
    win?.alby &&
    typeof candidate.signSchnorr === 'function' &&
    typeof candidate.on === 'function'
  ) {
    return 'Alby'
  }

  // Sidecar and Coaster inject both `window.nostr` and `window.webln`, and mark the latter with a
  // non-enumerable `isSidecar` / `isCoaster`.
  const webln = win?.webln as { isSidecar?: unknown; isCoaster?: unknown } | null | undefined
  if (webln && typeof webln === 'object') {
    if (webln.isSidecar === true) return 'Sidecar'
    if (webln.isCoaster === true) return 'Coaster'
  }

  return null
}

export function detectSignerEnvironment(
  win: SignerWindowLike | undefined = typeof window !== 'undefined'
    ? (window as unknown as SignerWindowLike)
    : undefined,
  nav: SignerNavigatorLike | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): SignerEnvironment {
  const ua = String(nav?.userAgent ?? '')
  const capabilities = getNip07Capabilities(win)
  const hasNip07 = capabilities.nip07
  const hasWindowNostr = getNostrCandidate(win) !== null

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
  // An installed iOS web app also drops `Safari/` from its user agent, but no client hosts it.
  const isStandaloneApp =
    nav?.standalone === true || win?.matchMedia?.('(display-mode: standalone)')?.matches === true
  const isIosWebView =
    !isStandaloneApp &&
    /(iPhone|iPod|iPad)/i.test(ua) &&
    /AppleWebKit/i.test(ua) &&
    !/Safari\//i.test(ua)
  const isWebView = isAmethyst || isNappletHost || isAndroidWebView || isIosWebView

  const isSafari =
    /Safari\//i.test(ua) &&
    !/Chrome|CriOS|FxiOS|Edg|EdgiOS|OPR|OPiOS|Android/i.test(ua) &&
    !isWebView

  const coarsePointer = Boolean(
    win?.matchMedia?.('(pointer: coarse)')?.matches && (win?.innerWidth ?? 9999) < 900
  )
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || coarsePointer

  // An unnamed WebView is only a Nostr client when it provides a signer; any app can embed one.
  const isInClientBrowser = Boolean(
    isAmethyst || isNappletHost || clientName || (isWebView && hasNip07)
  )
  const extensionName = detectExtensionName(win, clientName)

  return {
    hasNip07,
    hasWindowNostr,
    capabilities,
    extensionName,
    isSafari,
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
