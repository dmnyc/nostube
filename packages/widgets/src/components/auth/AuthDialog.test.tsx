import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AccountsContext } from 'applesauce-react'
import { AccountManager } from 'applesauce-accounts'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? _key,
  }),
}))

vi.mock('./LoginDialog', () => ({
  default: ({
    isOpen,
    initialShowAllMethods,
  }: {
    isOpen: boolean
    initialShowAllMethods?: boolean
  }) =>
    isOpen ? (
      <div
        data-testid="login-dialog"
        data-initial-show-all={String(Boolean(initialShowAllMethods))}
      />
    ) : null,
}))
vi.mock('./SignupDialog', () => ({
  default: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="signup-dialog" /> : null,
}))

import { AuthDialog } from './AuthDialog'

type SignerWindow = {
  nostr?: object
  __amethystBrowserExtras?: boolean
  __nappletNip07?: boolean
}

const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const originalUserAgent = navigator.userAgent

const extension = { getPublicKey: async () => 'b'.repeat(64), signEvent: async () => ({}) }

afterEach(() => {
  const win = window as SignerWindow
  delete win.nostr
  delete win.__amethystBrowserExtras
  delete win.__nappletNip07
  Object.defineProperty(navigator, 'userAgent', { value: originalUserAgent, configurable: true })
})

describe('AuthDialog', () => {
  it('leads with a Create account / Sign in choice before either flow', () => {
    render(
      <AuthDialog isOpen onClose={vi.fn()} onLogin={vi.fn()} relays={['wss://relay.example']} />
    )

    expect(screen.getByTestId('auth-entry-create-account')).toBeInTheDocument()
    expect(screen.getByTestId('auth-entry-sign-in')).toBeInTheDocument()
    expect(screen.queryByTestId('login-dialog')).not.toBeInTheDocument()
    expect(screen.queryByTestId('signup-dialog')).not.toBeInTheDocument()
  })

  it('routes "Sign in" to the existing LoginDialog flow', () => {
    render(
      <AuthDialog isOpen onClose={vi.fn()} onLogin={vi.fn()} relays={['wss://relay.example']} />
    )

    fireEvent.click(screen.getByTestId('auth-entry-sign-in'))

    expect(screen.getByTestId('login-dialog')).toBeInTheDocument()
  })

  it('routes "Create account" to the existing SignupDialog flow', () => {
    render(
      <AuthDialog isOpen onClose={vi.fn()} onLogin={vi.fn()} relays={['wss://relay.example']} />
    )

    fireEvent.click(screen.getByTestId('auth-entry-create-account'))

    expect(screen.getByTestId('signup-dialog')).toBeInTheDocument()
  })

  it('resets to the choice screen each time it is reopened', () => {
    const { rerender } = render(
      <AuthDialog isOpen onClose={vi.fn()} onLogin={vi.fn()} relays={['wss://relay.example']} />
    )
    fireEvent.click(screen.getByTestId('auth-entry-sign-in'))
    expect(screen.getByTestId('login-dialog')).toBeInTheDocument()

    rerender(
      <AuthDialog
        isOpen={false}
        onClose={vi.fn()}
        onLogin={vi.fn()}
        relays={['wss://relay.example']}
      />
    )
    rerender(
      <AuthDialog isOpen onClose={vi.fn()} onLogin={vi.fn()} relays={['wss://relay.example']} />
    )

    expect(screen.getByTestId('auth-entry-create-account')).toBeInTheDocument()
  })

  it('leads with one-click Amethyst sign-in directly when opened inside Amethyst', async () => {
    const win = window as SignerWindow
    win.__amethystBrowserExtras = true
    win.__nappletNip07 = true
    win.nostr = extension

    const manager = new AccountManager()
    const onLogin = vi.fn()
    const onClose = vi.fn()

    render(
      <AccountsContext.Provider value={manager}>
        <AuthDialog isOpen onClose={onClose} onLogin={onLogin} relays={['wss://relay.example']} />
      </AccountsContext.Provider>
    )

    const connectBtn = screen.getByTestId('in-client-signer-connect')
    expect(connectBtn).toHaveTextContent('Sign in with Amethyst')
    expect(screen.queryByTestId('auth-entry-sign-in')).not.toBeInTheDocument()

    fireEvent.click(connectBtn)

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledTimes(1)
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(manager.getActive()?.pubkey).toBe('b'.repeat(64))
  })

  it('routes "Use a different sign-in method" to LoginDialog with all methods visible', () => {
    const win = window as SignerWindow
    win.__amethystBrowserExtras = true
    win.__nappletNip07 = true
    win.nostr = extension

    render(
      <AccountsContext.Provider value={new AccountManager()}>
        <AuthDialog isOpen onClose={vi.fn()} onLogin={vi.fn()} relays={['wss://relay.example']} />
      </AccountsContext.Provider>
    )

    fireEvent.click(screen.getByTestId('in-client-other-methods'))

    const loginDialog = screen.getByTestId('login-dialog')
    expect(loginDialog).toBeInTheDocument()
    expect(loginDialog).toHaveAttribute('data-initial-show-all', 'true')
  })

  it('keeps the choice screen in standalone mobile Safari with Nostr Build Shack', () => {
    Object.defineProperty(navigator, 'userAgent', { value: IOS_SAFARI_UA, configurable: true })
    ;(window as SignerWindow).nostr = extension

    render(
      <AccountsContext.Provider value={new AccountManager()}>
        <AuthDialog isOpen onClose={vi.fn()} onLogin={vi.fn()} relays={['wss://relay.example']} />
      </AccountsContext.Provider>
    )

    expect(screen.getByTestId('auth-entry-create-account')).toBeInTheDocument()
    expect(screen.getByTestId('auth-entry-sign-in')).toBeInTheDocument()
    expect(screen.queryByTestId('in-client-signer-connect')).not.toBeInTheDocument()
  })
})
