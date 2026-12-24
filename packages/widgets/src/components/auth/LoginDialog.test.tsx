import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AccountsContext } from 'applesauce-react'
import { AccountManager } from 'applesauce-accounts'

// The QR tab is the default; its handshake is not under test here.
vi.mock('./QRCodeLogin', () => ({ QRCodeLogin: () => null }))

import LoginDialog from './LoginDialog'

type SignerWindow = {
  nostr?: object
  webln?: object
  alby?: object
  __amethystBrowserExtras?: boolean
  __nappletNip07?: boolean
  __nappletDirectBridge?: boolean
}

const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const ANDROID_WEBVIEW_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36'

const originalUserAgent = navigator.userAgent
const setUserAgent = (ua: string) => {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true })
}

const extension = { getPublicKey: async () => 'a'.repeat(64), signEvent: async () => ({}) }
const fullExtension = {
  ...extension,
  nip44: { encrypt: async () => '', decrypt: async () => '' },
  nip04: { encrypt: async () => '', decrypt: async () => '' },
}

const renderDialog = (
  props?: Partial<{ onSignup: () => void; onLogin: () => void; onClose: () => void }>
) => {
  const manager = new AccountManager()
  const onLogin = props?.onLogin ?? vi.fn()
  const onClose = props?.onClose ?? vi.fn()
  const result = render(
    <AccountsContext.Provider value={manager}>
      <LoginDialog
        isOpen
        onClose={onClose}
        onLogin={onLogin}
        onSignup={props?.onSignup}
        relays={[]}
      />
    </AccountsContext.Provider>
  )
  return { ...result, manager, onLogin, onClose }
}

afterEach(() => {
  const win = window as SignerWindow
  delete win.nostr
  delete win.webln
  delete win.alby
  delete win.__amethystBrowserExtras
  delete win.__nappletNip07
  delete win.__nappletDirectBridge
  setUserAgent(originalUserAgent)
  vi.useRealTimers()
})

describe('LoginDialog', () => {
  it('offers signing up only when the host handles it', () => {
    const { unmount } = renderDialog()
    expect(screen.queryByRole('button', { name: 'Sign up' })).toBeNull()
    unmount()
    renderDialog({ onSignup: vi.fn() })
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeInTheDocument()
  })

  it('offers the extension login on a desktop browser without an extension, with a hint', () => {
    renderDialog()
    const tab = screen.getByRole('tab', { name: 'Extension' })
    expect(tab).toHaveAttribute('aria-selected', 'false')
    expect(screen.queryByText('Recommended')).toBeNull()
    fireEvent.mouseDown(tab)
    expect(screen.getByText(/No extension found in this browser/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Login with Extension' })).toBeEnabled()
  })

  it('picks up an extension that injects after the dialog opened and recommends it', async () => {
    vi.useFakeTimers()
    renderDialog()
    expect(screen.getByRole('tab', { name: 'QR' })).toHaveAttribute('aria-selected', 'true')
    ;(window as SignerWindow).nostr = extension
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.getByRole('tab', { name: /Extension/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Recommended')).toBeInTheDocument()
    expect(screen.getByTestId('extension-capabilities')).toHaveTextContent('Ready · NIP-07')
    expect(screen.getByText(/Private playlists and drafts require NIP-44/)).toBeInTheDocument()
  })

  it('autodetects Sidecar on desktop and displays full compatibility and Sidecar CTA', async () => {
    const webln = {}
    Object.defineProperty(webln, 'isSidecar', { value: true, enumerable: false })
    ;(window as SignerWindow).webln = webln
    ;(window as SignerWindow).nostr = fullExtension

    const { onLogin, onClose, manager } = renderDialog()

    const tab = screen.getByRole('tab', { name: 'Sidecar' })
    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('extension-detected-status')).toHaveTextContent('Sidecar')
    expect(screen.getByText('Recommended')).toBeInTheDocument()

    const capabilities = screen.getByTestId('extension-capabilities')
    expect(capabilities).toHaveTextContent('Ready · NIP-07, NIP-44, NIP-04')
    expect(screen.queryByText(/Private playlists and drafts require NIP-44/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Login with Sidecar' }))

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledTimes(1)
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(manager.getActive()?.pubkey).toBe('a'.repeat(64))
  })

  it('keeps the extension tab available on mobile browsers without an extension', () => {
    setUserAgent(IOS_SAFARI_UA)
    renderDialog()
    expect(screen.getByRole('tab', { name: 'QR' })).toHaveAttribute('aria-selected', 'true')
    const tab = screen.getByRole('tab', { name: 'Extension' })
    expect(tab).toHaveAttribute('aria-selected', 'false')
    fireEvent.mouseDown(tab)
    expect(screen.getByText(/Nostr Build Shack/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Login with Extension' })).toBeEnabled()
  })

  it('auto-selects and verifies a mobile Safari NIP-07 + NIP-44 extension (e.g. Nostr Build Shack)', async () => {
    setUserAgent(IOS_SAFARI_UA)
    ;(window as SignerWindow).nostr = {
      ...extension,
      nip44: { encrypt: async () => '', decrypt: async () => '' },
    }
    const { onLogin, onClose, manager } = renderDialog()

    expect(screen.getByRole('tab', { name: 'Extension' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('extension-detected-status')).toHaveTextContent('Safari extension')
    expect(screen.getByText('Recommended')).toBeInTheDocument()
    expect(screen.getByTestId('extension-capabilities')).toHaveTextContent('Ready · NIP-07, NIP-44')

    fireEvent.click(screen.getByRole('button', { name: 'Login with Extension' }))

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledTimes(1)
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(manager.getActive()?.pubkey).toBe('a'.repeat(64))
  })

  it('flags an incompatible window.nostr stub and disables extension login', () => {
    ;(window as SignerWindow).nostr = { getPublicKey: async () => 'a'.repeat(64) }
    renderDialog()

    const tab = screen.getByRole('tab', { name: 'Extension' })
    expect(tab).toHaveAttribute('aria-selected', 'false')
    fireEvent.mouseDown(tab)

    expect(screen.getByTestId('extension-detected-status')).toHaveTextContent(
      'Incompatible extension'
    )
    expect(screen.getByTestId('extension-incompatible-status')).toHaveTextContent(
      'Missing required NIP-07 methods'
    )
    expect(screen.getByRole('button', { name: 'Login with Extension' })).toBeDisabled()
  })

  it('suggests reopening the tab when the client stays silent, and still accepts a late approval', async () => {
    vi.useFakeTimers()
    setUserAgent(ANDROID_WEBVIEW_UA)
    let approve = (_pubkey: string) => {}
    const win = window as SignerWindow
    win.__amethystBrowserExtras = true
    win.nostr = {
      ...fullExtension,
      getPublicKey: () => new Promise<string>(resolve => (approve = resolve)),
    }
    const { onLogin } = renderDialog()
    fireEvent.click(screen.getByTestId('in-client-signer-connect'))

    await act(() => vi.advanceTimersByTimeAsync(29_000))
    expect(screen.queryByText(/No response from Amethyst yet/)).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(2_000))
    expect(screen.getByText(/No response from Amethyst yet/)).toBeInTheDocument()

    await act(async () => {
      approve('a'.repeat(64))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(onLogin).toHaveBeenCalledOnce()
    expect(screen.queryByText(/No response from Amethyst yet/)).toBeNull()
  })

  it('leads with one-click Amethyst sign-in inside Amethyst and expands to all tabs on request', async () => {
    setUserAgent(ANDROID_WEBVIEW_UA)
    const win = window as SignerWindow
    win.__amethystBrowserExtras = true
    win.__nappletNip07 = true
    win.nostr = extension

    const { onLogin, onClose, manager, unmount } = renderDialog()

    expect(screen.queryByRole('tablist')).toBeNull()
    const connectBtn = screen.getByTestId('in-client-signer-connect')
    expect(connectBtn).toHaveTextContent('Sign in with Amethyst')
    expect(connectBtn).toHaveTextContent('Amethyst built-in signer ready')

    fireEvent.click(connectBtn)
    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledTimes(1)
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(manager.getActive()?.pubkey).toBe('a'.repeat(64))

    unmount()

    renderDialog()
    fireEvent.click(screen.getByTestId('in-client-other-methods'))
    expect(screen.getByRole('tablist')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Amethyst/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Sign in with Amethyst' })).toBeInTheDocument()
  })
})
