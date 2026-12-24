// @vitest-environment node
// jsdom's crypto realm is incompatible with the real signing implementation.
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  finalizeEvent,
  getPublicKey,
  nip19,
  verifiedSymbol,
  type EventTemplate,
  type VerifiedEvent,
} from 'nostr-tools'
import {
  AccountExtensionSigner,
  normalizeNip07Pubkey,
  sanitizeEventTemplate,
} from './extension-signer'
import { createDefer } from 'applesauce-core/promise'
import { restoreAccount } from './useAccountPersistence'

const secret = Uint8Array.from({ length: 32 }, (_, i) => i + 1)
const otherSecret = Uint8Array.from({ length: 32 }, (_, i) => i + 2)
const pubkey = getPublicKey(secret)
const otherPubkey = getPublicKey(otherSecret)
const template: EventTemplate = { kind: 1, content: 'hello', tags: [], created_at: 1 }

function installNostr(nostr: {
  getPublicKey: () => Promise<string>
  signEvent: (event: EventTemplate) => Promise<unknown>
  nip04?: unknown
  nip44?: unknown
}) {
  const window = new EventTarget()
  Object.assign(window, { nostr })
  vi.stubGlobal('window', window)
  return window
}

afterEach(() => vi.unstubAllGlobals())

describe('account-bound extension signer', () => {
  it('blocks the restored account signer before signing or publishing after a switch', async () => {
    let currentPubkey = pubkey
    const signEvent = vi.fn(async (event: EventTemplate) => finalizeEvent(event, secret))
    const window = installNostr({ getPublicKey: async () => currentPubkey, signEvent })
    const changed = vi.fn((_event: Event) => {})
    window.addEventListener('nostube:extension-key-changed', changed)
    const account = await restoreAccount({ pubkey, method: 'extension', createdAt: 0 }, true)
    expect(account).not.toBeNull()
    currentPubkey = otherPubkey
    const publish = vi.fn()
    await expect(
      (async () => publish(await account!.signer.signEvent(template)))()
    ).rejects.toThrow('different account')
    expect(signEvent).not.toHaveBeenCalled()
    expect(publish).not.toHaveBeenCalled()
    expect(changed).toHaveBeenCalledOnce()
    expect((changed.mock.calls[0][0] as CustomEvent).detail).toEqual({
      expectedPubkey: pubkey,
      actualPubkey: otherPubkey,
    })
  })

  it('rejects a different key returned while a signing prompt is pending, even with an invalid signature', async () => {
    const pending = createDefer<VerifiedEvent>()
    const signEvent = vi.fn(() => pending)
    const window = installNostr({ getPublicKey: async () => pubkey, signEvent })
    const changed = vi.fn((_event: Event) => {})
    window.addEventListener('nostube:extension-key-changed', changed)
    const signing = new AccountExtensionSigner(pubkey).signEvent(template)
    await vi.waitFor(() => expect(signEvent).toHaveBeenCalledOnce())
    const wrong = finalizeEvent(template, otherSecret)
    wrong.sig = '00'.repeat(64)
    pending.resolve(wrong)
    await expect(signing).rejects.toThrow('different account')
    expect((changed.mock.calls[0][0] as CustomEvent).detail.actualPubkey).toBe(otherPubkey)
  })

  it('rejects invalid signatures despite a forged verified symbol', async () => {
    const invalid = finalizeEvent(template, secret)
    invalid.sig = '00'.repeat(64)
    invalid[verifiedSymbol] = true
    installNostr({ getPublicKey: async () => pubkey, signEvent: async () => invalid })
    await expect(new AccountExtensionSigner(pubkey).signEvent(template)).rejects.toThrow(
      'Extension returned an invalid event'
    )
  })

  it('returns a valid event and preserves signer rejection', async () => {
    const rejected = new Error('User rejected request')
    const signEvent = vi.fn(async (event: EventTemplate) => finalizeEvent(event, secret))
    installNostr({ getPublicKey: async () => pubkey, signEvent })
    const signer = new AccountExtensionSigner(pubkey)
    expect((await signer.signEvent(template)).pubkey).toBe(pubkey)
    signEvent.mockRejectedValueOnce(rejected)
    await expect(signer.signEvent(template)).rejects.toBe(rejected)
  })

  it('rejects a signed event whose pubkey is an npub, which relays would refuse', async () => {
    const signed = { ...finalizeEvent(template, secret), pubkey: nip19.npubEncode(pubkey) }
    installNostr({ getPublicKey: async () => pubkey, signEvent: async () => signed })
    await expect(new AccountExtensionSigner(pubkey).signEvent(template)).rejects.toThrow(
      'Extension returned an invalid event'
    )
  })

  it('normalizes uppercase hex and npub pubkeys and strips non-template fields before signEvent', async () => {
    expect(normalizeNip07Pubkey(pubkey.toUpperCase())).toBe(pubkey)
    expect(normalizeNip07Pubkey(nip19.npubEncode(pubkey))).toBe(pubkey)
    expect(normalizeNip07Pubkey('not-a-key')).toBeNull()

    let receivedTemplate: Record<string, unknown> | null = null
    const signEvent = vi.fn(async (event: EventTemplate) => {
      receivedTemplate = { ...event }
      return finalizeEvent({ ...event }, secret)
    })
    installNostr({ getPublicKey: async () => pubkey.toUpperCase(), signEvent })
    const signer = new AccountExtensionSigner(pubkey)
    const dirty = {
      ...template,
      extraFn: () => {},
      extraUndef: undefined,
    } as unknown as EventTemplate
    await signer.signEvent(dirty)
    expect(receivedTemplate).toEqual(sanitizeEventTemplate(template))
    expect(Object.keys(receivedTemplate!)).toEqual(['kind', 'created_at', 'tags', 'content'])
  })

  it('exposes nip44/nip04 only when both encrypt and decrypt functions exist', async () => {
    const encrypt = vi.fn(async (_pk: string, text: string) => `enc:${text}`)
    const decrypt = vi.fn(async (_pk: string, text: string) => `dec:${text}`)
    installNostr({
      getPublicKey: async () => pubkey,
      signEvent: async event => finalizeEvent(event, secret),
      nip44: { encrypt, decrypt },
      nip04: { encrypt },
    })
    const signer = new AccountExtensionSigner(pubkey)
    expect(signer.nip04).toBeUndefined()
    expect(signer.nip44).toBeDefined()
    expect(await signer.nip44!.encrypt(pubkey, 'hi')).toBe('enc:hi')
    expect(await signer.nip44!.decrypt(pubkey, 'cipher')).toBe('dec:cipher')
  })
})
