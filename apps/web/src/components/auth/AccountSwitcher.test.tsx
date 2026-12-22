import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import { AccountsContext } from 'applesauce-react'
import { AccountManager } from 'applesauce-accounts'
import {
  ExtensionAccount,
  NostrConnectAccount,
  PrivateKeyAccount,
} from 'applesauce-accounts/accounts'
import { ExtensionSigner, NostrConnectSigner, PrivateKeySigner } from 'applesauce-signers'
import i18n from '@/i18n/config'
import { AccountSwitcher } from './AccountSwitcher'

vi.mock('./WalletMenuItem', () => ({ WalletMenuItem: () => null }))
vi.mock('@/hooks', () => ({
  useProfile: () => ({ name: 'Test User' }),
  removeAccountFromStorage: vi.fn(),
  saveActiveAccount: vi.fn(),
}))

type SignerWindow = {
  nostr?: object
  webln?: object
  __amethystBrowserExtras?: boolean
  __nappletNip07?: boolean
}

const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const originalUserAgent = navigator.userAgent
const setUserAgent = (ua: string) => {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true })
}

const PUBKEY_A = 'a'.repeat(64)
const PUBKEY_B = 'b'.repeat(64)

function renderSwitcher(manager: AccountManager) {
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <AccountsContext.Provider value={manager}>
          <AccountSwitcher />
        </AccountsContext.Provider>
      </MemoryRouter>
    </I18nextProvider>
  )
  const trigger = screen.getByRole('button')
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
}

afterEach(() => {
  const win = window as SignerWindow
  delete win.nostr
  delete win.webln
  delete win.__amethystBrowserExtras
  delete win.__nappletNip07
  setUserAgent(originalUserAgent)
})

describe('AccountSwitcher connected signer indicator', () => {
  it('shows Extension (NIP-07) for a generic browser extension account', () => {
    const manager = new AccountManager()
    const account = new ExtensionAccount(PUBKEY_A, new ExtensionSigner())
    manager.addAccount(account)
    manager.setActive(account)

    renderSwitcher(manager)

    const signerInfo = screen.getByTestId('connected-signer-info')
    expect(signerInfo).toHaveTextContent('Signer')
    expect(signerInfo).toHaveTextContent('Extension (NIP-07)')
  })

  it('shows Sidecar (NIP-07) when Sidecar extension is active', () => {
    const win = window as SignerWindow
    const webln = {}
    Object.defineProperty(webln, 'isSidecar', { value: true, enumerable: false })
    win.webln = webln
    win.nostr = { getPublicKey: async () => PUBKEY_A, signEvent: async () => ({}) }

    const manager = new AccountManager()
    const account = new ExtensionAccount(PUBKEY_A, new ExtensionSigner())
    manager.addAccount(account)
    manager.setActive(account)

    renderSwitcher(manager)

    expect(screen.getByTestId('connected-signer-info')).toHaveTextContent('Sidecar (NIP-07)')
  })

  it('shows Safari extension (NIP-07) on iOS Safari with a NIP-07 extension', () => {
    setUserAgent(IOS_SAFARI_UA)
    const win = window as SignerWindow
    win.nostr = { getPublicKey: async () => PUBKEY_A, signEvent: async () => ({}) }

    const manager = new AccountManager()
    const account = new ExtensionAccount(PUBKEY_A, new ExtensionSigner())
    manager.addAccount(account)
    manager.setActive(account)

    renderSwitcher(manager)

    expect(screen.getByTestId('connected-signer-info')).toHaveTextContent(
      'Safari extension (NIP-07)'
    )
  })

  it('shows Amethyst (NIP-07) when connected inside Amethyst', () => {
    const win = window as SignerWindow
    win.__amethystBrowserExtras = true
    win.__nappletNip07 = true
    win.nostr = { getPublicKey: async () => PUBKEY_A, signEvent: async () => ({}) }

    const manager = new AccountManager()
    const account = new ExtensionAccount(PUBKEY_A, new ExtensionSigner())
    manager.addAccount(account)
    manager.setActive(account)

    renderSwitcher(manager)

    expect(screen.getByTestId('connected-signer-info')).toHaveTextContent('Amethyst (NIP-07)')
  })

  it('shows Remote signer (NIP-46) for a bunker/nostrconnect account', () => {
    const manager = new AccountManager()
    const signer = new NostrConnectSigner({
      relays: ['wss://relay.example'],
      subscriptionMethod: () => ({ subscribe: () => ({ unsubscribe: () => {} }) }) as never,
      publishMethod: async () => {},
    })
    const account = new NostrConnectAccount(PUBKEY_A, signer)
    manager.addAccount(account)
    manager.setActive(account)

    renderSwitcher(manager)

    expect(screen.getByTestId('connected-signer-info')).toHaveTextContent('Remote signer (NIP-46)')
  })

  it('shows Secret key (nsec) for a private key account and labels other accounts', () => {
    const manager = new AccountManager()
    const nsecAccount = new PrivateKeyAccount(
      PUBKEY_A,
      new PrivateKeySigner(new Uint8Array(32).fill(1))
    )
    const extAccount = new ExtensionAccount(PUBKEY_B, new ExtensionSigner())
    manager.addAccount(nsecAccount)
    manager.addAccount(extAccount)
    manager.setActive(nsecAccount)

    renderSwitcher(manager)

    expect(screen.getByTestId('connected-signer-info')).toHaveTextContent('Secret key (nsec)')
    expect(screen.getByText('Extension (NIP-07)')).toBeInTheDocument()
  })
})
