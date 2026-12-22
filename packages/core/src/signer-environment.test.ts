import { describe, expect, it } from 'vitest'
import { detectSignerEnvironment, hasNip07Signer } from './signer-environment'

const validNostr = {
  getPublicKey: () => Promise.resolve('a'.repeat(64)),
  signEvent: () => Promise.resolve({}),
}

describe('hasNip07Signer', () => {
  it('requires both getPublicKey and signEvent functions', () => {
    expect(hasNip07Signer(undefined)).toBe(false)
    expect(hasNip07Signer({})).toBe(false)
    expect(hasNip07Signer({ nostr: {} })).toBe(false)
    expect(hasNip07Signer({ nostr: { getPublicKey: () => Promise.resolve('a') } })).toBe(false)
    expect(hasNip07Signer({ nostr: validNostr })).toBe(true)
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
    expect(env.isAmethyst).toBe(true)
    expect(env.isNappletHost).toBe(true)
    expect(env.isInClientBrowser).toBe(true)
    expect(env.clientName).toBe('Amethyst')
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
    expect(env.collapseAlternativeSigners).toBe(true)
  })

  it('detects mobile Safari with a NIP-07 extension (e.g. Nostr Build Shack) as mobile extension', () => {
    const env = detectSignerEnvironment(
      { nostr: validNostr },
      {
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      }
    )

    expect(env.hasNip07).toBe(true)
    expect(env.isMobile).toBe(true)
    expect(env.isWebView).toBe(false)
    expect(env.isInClientBrowser).toBe(false)
    expect(env.collapseAlternativeSigners).toBe(false)
    expect(env.preferRemoteSigner).toBe(false)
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
    expect(env.isMobile).toBe(true)
    expect(env.isWebView).toBe(true)
    expect(env.isInClientBrowser).toBe(true)
    expect(env.collapseAlternativeSigners).toBe(true)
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
    expect(env.isMobile).toBe(false)
    expect(env.isInClientBrowser).toBe(false)
    expect(env.collapseAlternativeSigners).toBe(false)
    expect(env.preferRemoteSigner).toBe(false)
  })
})
