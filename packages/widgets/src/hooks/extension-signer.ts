import { ExtensionMissingError, ExtensionSigner } from 'applesauce-signers'
import {
  nip19,
  verifyEvent,
  type EventTemplate,
  type NostrEvent,
  type VerifiedEvent,
} from 'nostr-tools'
import type { WindowNostr } from 'nostr-tools/nip07'
import i18next from 'i18next'
import { hasNip07Signer } from '@nostube/core/signer-environment'

interface NipCryptoAdapter {
  encrypt: (pubkey: string, plaintext: string) => Promise<string>
  decrypt: (pubkey: string, ciphertext: string) => Promise<string>
}

/**
 * Normalizes a NIP-07 `getPublicKey()` response to lowercase 64-char hex.
 * Accepts uppercase hex and `npub1...` strings returned by some signers.
 */
export function normalizeNip07Pubkey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (/^[a-fA-F0-9]{64}$/.test(trimmed)) {
    return trimmed.toLowerCase()
  }
  if (/^npub1[0-9a-z]+$/i.test(trimmed)) {
    try {
      const decoded = nip19.decode(trimmed.toLowerCase())
      if (decoded.type === 'npub' && /^[a-f0-9]{64}$/.test(decoded.data)) {
        return decoded.data
      }
    } catch {
      return null
    }
  }
  return null
}

/**
 * Returns a plain, structured-clone-safe EventTemplate for extension bridges
 * (Chromium `postMessage` like Sidecar and iOS Safari WebKit bridges like Nostr Build Shack).
 */
export function sanitizeEventTemplate(template: EventTemplate): EventTemplate {
  return {
    kind: template.kind,
    created_at: template.created_at,
    tags: Array.isArray(template.tags)
      ? template.tags.map(tag => (Array.isArray(tag) ? tag.map(String) : []))
      : [],
    content:
      typeof template.content === 'string' ? template.content : String(template.content ?? ''),
  }
}

function getSafeCryptoAdapter(candidate: unknown): NipCryptoAdapter | undefined {
  if (!candidate || typeof candidate !== 'object') return undefined
  const obj = candidate as { encrypt?: unknown; decrypt?: unknown }
  if (typeof obj.encrypt !== 'function' || typeof obj.decrypt !== 'function') {
    return undefined
  }
  return {
    encrypt: (pubkey: string, plaintext: string) =>
      (obj.encrypt as NipCryptoAdapter['encrypt']).call(obj, pubkey, plaintext),
    decrypt: (pubkey: string, ciphertext: string) =>
      (obj.decrypt as NipCryptoAdapter['decrypt']).call(obj, pubkey, ciphertext),
  }
}

function checkPubkey(expectedPubkey: string, actualPubkey: string): void {
  const expected = normalizeNip07Pubkey(expectedPubkey) ?? expectedPubkey
  const actual = normalizeNip07Pubkey(actualPubkey) ?? actualPubkey
  if (actual === expected) return
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent('nostube:extension-key-changed', {
        detail: { expectedPubkey: expected, actualPubkey: actual },
      })
    )
  }
  throw new Error(
    i18next.t('auth.extensionAccount.changedError', {
      defaultValue:
        'The browser extension is using a different account. Switch back in your signer or sign in again in Nostube.',
    })
  )
}

export class AccountExtensionSigner extends ExtensionSigner {
  constructor(private readonly expectedPubkey: string) {
    super({
      verifyEvent: (event: NostrEvent): event is VerifiedEvent => {
        const normalizedEventPubkey = normalizeNip07Pubkey(event.pubkey) ?? event.pubkey
        checkPubkey(expectedPubkey, normalizedEventPubkey)
        // Extension-provided verification symbols must not bypass signature verification.
        const { kind, created_at, tags, content, id, sig } = event
        return verifyEvent(
          JSON.parse(
            JSON.stringify({
              kind,
              created_at,
              tags,
              content,
              pubkey: normalizedEventPubkey,
              id,
              sig,
            })
          ) as NostrEvent
        )
      },
    })
  }

  override get nip04(): NipCryptoAdapter | undefined {
    const nostr =
      typeof window !== 'undefined' ? (window as Window & { nostr?: WindowNostr }).nostr : undefined
    return getSafeCryptoAdapter(nostr?.nip04)
  }

  override get nip44(): NipCryptoAdapter | undefined {
    const nostr =
      typeof window !== 'undefined' ? (window as Window & { nostr?: WindowNostr }).nostr : undefined
    return getSafeCryptoAdapter(nostr?.nip44)
  }

  override async signEvent(template: EventTemplate): Promise<VerifiedEvent> {
    if (!hasNip07Signer()) throw new ExtensionMissingError('Signer extension missing')
    const nostr = (window as Window & { nostr?: WindowNostr }).nostr!
    const rawPubkey = await nostr.getPublicKey()
    checkPubkey(this.expectedPubkey, normalizeNip07Pubkey(rawPubkey) ?? String(rawPubkey))
    return super.signEvent(sanitizeEventTemplate(template))
  }
}
