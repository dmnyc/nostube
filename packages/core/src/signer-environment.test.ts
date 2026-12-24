import { describe, expect, it, vi } from 'vitest'
import {
  detectExtensionName,
  detectSignerEnvironment,
  getNip07Capabilities,
  hasNip07Signer,
} from './signer-environment'

const validNostr = {
  getPublicKey: () => Promise.resolve('a'.repeat(64)),
  signEvent: () => Promise.resolve({}),
}

const fullNostr = {
  ...validNostr,
  getRelays: () => Promise.resolve({}),
  nip04: {
    encrypt: () => Promise.resolve(''),
    decrypt: () => Promise.resolve(''),
  },
  nip44: {
    encrypt: () => Promise.resolve(''),
    decrypt: () => Promise.resolve(''),
  },
}

describe('hasNip07Signer & getNip07Capabilities', () => {
  it('requires both getPublicKey and signEvent functions', () => {
    expect(hasNip07Signer(undefined)).toBe(false)
    expect(hasNip07Signer({})).toBe(false)
    expect(hasNip07Signer({ nostr: {} })).toBe(false)
    expect(hasNip07Signer({ nostr: { getPublicKey: () => Promise.resolve('a') } })).toBe(false)
    expect(hasNip07Signer({ nostr: validNostr })).toBe(true)
  })

  it('probes NIP-07, NIP-44, NIP-04, and getRelays accurately and ignores partial objects', () => {
    expect(getNip07Capabilities({ nostr: fullNostr })).toEqual({
      nip07: true,
      nip44: true,
      nip04: true,
      getRelays: true,
    })

    expect(
      getNip07Capabilities({
        nostr: {
          ...validNostr,
          nip44: { encrypt: () => Promise.resolve('') },
          nip04: {},
        },
      })
    ).toEqual({
      nip07: true,
      nip44: false,
      nip04: false,
      getRelays: false,
    })
  })
})

describe('detectExtensionName', () => {
  it('identifies Sidecar via non-enumerable window.webln.isSidecar or window.nostr.isSidecar', () => {
    const webln = {}
    Object.defineProperty(webln, 'isSidecar', { value: true, enumerable: false })

    expect(detectExtensionName({ nostr: fullNostr, webln })).toBe('Sidecar')
    expect(detectExtensionName({ nostr: { ...validNostr, isSidecar: true } })).toBe('Sidecar')
  })

  it('identifies Coaster via non-enumerable window.webln.isCoaster or window.nostr.isCoaster', () => {
    const webln = {}
    Object.defineProperty(webln, 'isCoaster', { value: true })

    expect(detectExtensionName({ nostr: fullNostr, webln })).toBe('Coaster')
    expect(detectExtensionName({ nostr: { ...validNostr, isCoaster: true } })).toBe('Coaster')
  })

  it('trusts the marker on window.nostr over another wallet in window.webln', () => {
    const webln = {}
    Object.defineProperty(webln, 'isSidecar', { value: true })

    expect(detectExtensionName({ nostr: { ...fullNostr, isCoaster: true }, webln })).toBe('Coaster')
  })

  describe('extensions built on the nos2x provider', () => {
    // Shaped like the published providers: the tag is in the message, in a log prefix, or both.
    const messageTag = (tag: string) =>
      new Function(
        `return { _call(type, params) { window.postMessage({ ext: '${tag}', type }) } }`
      )()
    const minifiedTag = (tag: string) =>
      new Function(`return { _call(t, e) { window.postMessage({ext:"${tag}",type:t}) } }`)()
    const logTag = (tag: string) =>
      new Function(`return { _call(type) { console.log('%c[${tag}:%c' + type) } }`)()

    it.each([
      ['nos2x', 'nos2x'],
      ['nos2x-fox', 'nos2x-fox'],
      ['frost2x', 'frost2x'],
      ['horse', 'horse'],
      ['aka-profiles', 'AKA Profiles'],
      ['nostrconnect', 'Nostr Connect'],
    ])('identifies %s', (tag, name) => {
      for (const provider of [messageTag(tag), minifiedTag(tag), logTag(tag)]) {
        expect(detectExtensionName({ nostr: { ...fullNostr, ...provider } })).toBe(name)
      }
    })

    it('never calls the extension', () => {
      const _call = vi.fn()
      detectExtensionName({ nostr: { ...fullNostr, _call } })
      expect(_call).not.toHaveBeenCalled()
    })

    it('leaves unknown tags unnamed', () => {
      for (const tag of ['constructor', 'nos2x-other', 'seahorse']) {
        const nostr = { ...fullNostr, ...messageTag(tag) }
        expect(detectExtensionName({ nostr })).toBeNull()
      }
    })

    it('names the signer even when Coaster provides the wallet', () => {
      const webln = { isCoaster: true }
      const nostr = { ...fullNostr, ...messageTag('nos2x') }
      expect(detectExtensionName({ nostr, webln })).toBe('nos2x')
    })
  })

  it('identifies Alby only when window.nostr exposes Alby methods alongside window.alby', () => {
    const albyNostr = {
      ...fullNostr,
      signSchnorr: () => Promise.resolve(''),
      on: () => {},
    }
    expect(detectExtensionName({ nostr: albyNostr, alby: {} })).toBe('Alby')

    // If Sidecar overwrote window.nostr while Alby still left window.alby on window, do not mislabel as Alby
    const webln = {}
    Object.defineProperty(webln, 'isSidecar', { value: true, enumerable: false })
    expect(detectExtensionName({ nostr: fullNostr, alby: {}, webln })).toBe('Sidecar')
    expect(detectExtensionName({ nostr: fullNostr, alby: {} })).toBeNull()
  })

  it('supports explicit sanitized providerName/name hints and rejects invalid values', () => {
    expect(detectExtensionName({ nostr: { ...validNostr, providerName: 'My Signer' } })).toBe(
      'My Signer'
    )
    expect(
      detectExtensionName({ nostr: { ...validNostr, name: '<script>xss</script>' } })
    ).toBeNull()
    expect(detectExtensionName({ nostr: { ...validNostr, name: 'x'.repeat(50) } })).toBeNull()
  })
})

describe('detectSignerEnvironment', () => {
  it('identifies Amethyst in-app browser via __amethystBrowserExtras and __nappletNip07', () => {
    const env = detectSignerEnvironment(
      {
        __amethystBrowserExtras: true,
        __nappletDirectBridge: true,
        __nappletNip07: true,
        nostr: validNostr,
      },
      {
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; SM-A546U Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36',
      }
    )

    expect(env.hasNip07).toBe(true)
    expect(env.hasWindowNostr).toBe(true)
    expect(env.isAmethyst).toBe(true)
    expect(env.isNappletHost).toBe(true)
    expect(env.isInClientBrowser).toBe(true)
    expect(env.clientName).toBe('Amethyst')
    expect(env.extensionName).toBe('Amethyst')
    expect(env.isSafari).toBe(false)
    expect(env.collapseAlternativeSigners).toBe(true)
    expect(env.preferRemoteSigner).toBe(false)
  })

  it('identifies Amethyst Desktop in-app browser via napplet flags without mobile UA', () => {
    const env = detectSignerEnvironment(
      {
        __nappletDirectBridge: true,
        __nappletNip07: true,
        nostr: validNostr,
      },
      {
        userAgent:
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      }
    )

    expect(env.hasNip07).toBe(true)
    expect(env.isAmethyst).toBe(false)
    expect(env.isNappletHost).toBe(true)
    expect(env.isMobile).toBe(false)
    expect(env.isInClientBrowser).toBe(true)
    expect(env.clientName).toBeNull()
    expect(env.extensionName).toBeNull()
    expect(env.collapseAlternativeSigners).toBe(true)
  })

  it('detects mobile Safari with a NIP-07 + NIP-44 extension (e.g. Nostr Build Shack)', () => {
    const shackLikeNostr = {
      ...validNostr,
      nip44: {
        encrypt: () => Promise.resolve(''),
        decrypt: () => Promise.resolve(''),
      },
    }
    const env = detectSignerEnvironment(
      { nostr: shackLikeNostr },
      {
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      }
    )

    expect(env.hasNip07).toBe(true)
    expect(env.hasWindowNostr).toBe(true)
    expect(env.capabilities).toEqual({
      nip07: true,
      nip44: true,
      nip04: false,
      getRelays: false,
    })
    expect(env.extensionName).toBeNull()
    expect(env.isSafari).toBe(true)
    expect(env.isMobile).toBe(true)
    expect(env.isWebView).toBe(false)
    expect(env.isInClientBrowser).toBe(false)
    expect(env.collapseAlternativeSigners).toBe(false)
    expect(env.preferRemoteSigner).toBe(false)
  })

  it('detects Sidecar on desktop Chrome with full NIP-07/NIP-44/NIP-04 support', () => {
    const webln = {}
    Object.defineProperty(webln, 'isSidecar', { value: true, enumerable: false })

    const env = detectSignerEnvironment(
      { nostr: fullNostr, webln },
      {
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      }
    )

    expect(env.hasNip07).toBe(true)
    expect(env.extensionName).toBe('Sidecar')
    expect(env.capabilities).toEqual({
      nip07: true,
      nip44: true,
      nip04: true,
      getRelays: true,
    })
    expect(env.isSafari).toBe(false)
    expect(env.isMobile).toBe(false)
    expect(env.collapseAlternativeSigners).toBe(false)
  })

  it('flags an incomplete window.nostr stub as incompatible', () => {
    const env = detectSignerEnvironment(
      { nostr: { getPublicKey: () => Promise.resolve('a'.repeat(64)) } },
      {
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      }
    )

    expect(env.hasWindowNostr).toBe(true)
    expect(env.hasNip07).toBe(false)
    expect(env.capabilities.nip07).toBe(false)
    expect(env.extensionName).toBeNull()
  })

  it('detects iOS WebView with injected window.nostr as in-client browser', () => {
    const env = detectSignerEnvironment(
      { nostr: validNostr },
      {
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      }
    )

    expect(env.hasNip07).toBe(true)
    expect(env.isSafari).toBe(false)
    expect(env.isMobile).toBe(true)
    expect(env.isWebView).toBe(true)
    expect(env.isInClientBrowser).toBe(true)
    expect(env.collapseAlternativeSigners).toBe(true)
  })

  it('does not treat an installed iOS web app or a WebView without a signer as a Nostr client', () => {
    const userAgent =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'

    const installed = detectSignerEnvironment({}, { userAgent, standalone: true })
    expect(installed.isWebView).toBe(false)
    expect(installed.isInClientBrowser).toBe(false)

    const webView = detectSignerEnvironment({}, { userAgent })
    expect(webView.isWebView).toBe(true)
    expect(webView.isInClientBrowser).toBe(false)
  })

  it('prefers remote signer on mobile browsers without window.nostr', () => {
    const env = detectSignerEnvironment(
      {},
      {
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; SM-A546U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
      }
    )

    expect(env.hasNip07).toBe(false)
    expect(env.hasWindowNostr).toBe(false)
    expect(env.isMobile).toBe(true)
    expect(env.isInClientBrowser).toBe(false)
    expect(env.preferRemoteSigner).toBe(true)
    expect(env.collapseAlternativeSigners).toBe(false)
  })

  it('keeps standard desktop browser extension behavior', () => {
    const env = detectSignerEnvironment(
      { nostr: validNostr },
      {
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      }
    )

    expect(env.hasNip07).toBe(true)
    expect(env.extensionName).toBeNull()
    expect(env.isSafari).toBe(false)
    expect(env.isMobile).toBe(false)
    expect(env.isInClientBrowser).toBe(false)
    expect(env.collapseAlternativeSigners).toBe(false)
    expect(env.preferRemoteSigner).toBe(false)
  })
})
