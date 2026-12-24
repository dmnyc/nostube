import React, { useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, Loader2, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { detectSignerEnvironment, type SignerEnvironment } from '@nostube/core/signer-environment'
import { Alert, AlertDescription } from '../alert'
import { Button } from '../button'

function sameSignerEnvironment(a: SignerEnvironment, b: SignerEnvironment): boolean {
  return (
    a.hasNip07 === b.hasNip07 &&
    a.hasWindowNostr === b.hasWindowNostr &&
    a.extensionName === b.extensionName &&
    a.isSafari === b.isSafari &&
    a.capabilities.nip07 === b.capabilities.nip07 &&
    a.capabilities.nip44 === b.capabilities.nip44 &&
    a.capabilities.nip04 === b.capabilities.nip04 &&
    a.capabilities.getRelays === b.capabilities.getRelays &&
    a.isAmethyst === b.isAmethyst &&
    a.isNappletHost === b.isNappletHost &&
    a.isWebView === b.isWebView &&
    a.isMobile === b.isMobile &&
    a.isInClientBrowser === b.isInClientBrowser &&
    a.clientName === b.clientName &&
    a.preferRemoteSigner === b.preferRemoteSigner &&
    a.collapseAlternativeSigners === b.collapseAlternativeSigners
  )
}

/**
 * Tracks the runtime NIP-07 / in-client browser environment while `active` is true.
 * Extensions (including mobile Safari extensions like Nostr Build Shack and in-app
 * WebView bridges like Amethyst) may inject `window.nostr` slightly after load.
 */
export function useSignerEnvironment(active: boolean): SignerEnvironment {
  const [env, setEnv] = useState<SignerEnvironment>(() => detectSignerEnvironment())

  useEffect(() => {
    if (!active) return

    const sync = () => {
      const next = detectSignerEnvironment()
      setEnv(prev => (sameSignerEnvironment(prev, next) ? prev : next))
    }

    sync()
    const timer = window.setInterval(sync, 250)
    return () => {
      window.clearInterval(timer)
    }
  }, [active])

  return env
}

export interface InClientSignerCardProps {
  signerEnv: SignerEnvironment
  isLoading: boolean
  error: string | null
  onConnect: () => void
  onShowOtherMethods: () => void
  onSignup?: () => void
}

const SLOW_SIGNER_MS = 30_000

/**
 * Rendered while a sign-in is pending; speaks up once the client has been silent for a while.
 * A browser tab that lost its link to the client never answers, not even after a reload. The
 * request stays pending, so a late approval still signs in.
 */
const SlowSignerHint: React.FC<{ client: string | null }> = ({ client }) => {
  const { t } = useTranslation()
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setIsSlow(true), SLOW_SIGNER_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [])

  return (
    <div role="status">
      {isSlow && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            {client ? t('auth.login.slowClient', { client }) : t('auth.login.slowSigner')}
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/**
 * One-tap sign-in hero shown when Nostube is opened inside a Nostr client's
 * built-in browser (such as Amethyst) that injects a NIP-07 `window.nostr`
 * signer directly into the page.
 */
export const InClientSignerCard: React.FC<InClientSignerCardProps> = ({
  signerEnv,
  isLoading,
  error,
  onConnect,
  onShowOtherMethods,
  onSignup,
}) => {
  const { t } = useTranslation()
  const client = signerEnv.clientName

  const readyLabel = client
    ? t('auth.login.inClientReady', {
        client,
        defaultValue: `${client} built-in signer ready`,
      })
    : t('auth.login.inClientReadyGeneric', {
        defaultValue: 'Built-in Nostr signer ready',
      })

  const heading = client
    ? t('auth.login.signInWithClient', {
        client,
        defaultValue: `Sign in with ${client}`,
      })
    : t('auth.login.signInWithBuiltInSigner', {
        defaultValue: 'Built-in Nostr Signer',
      })

  const subtext = isLoading
    ? client
      ? t('auth.login.waitingForClient', {
          client,
          defaultValue: `Waiting for ${client} to approve...`,
        })
      : t('auth.login.waitingForSigner', {
          defaultValue: 'Waiting for your signer to approve...',
        })
    : client
      ? t('auth.login.inClientTapDescription', {
          client,
          defaultValue: `Tap to approve with your ${client} key`,
        })
      : t('auth.login.inClientTapDescriptionGeneric', {
          defaultValue: 'Tap to approve with your built-in Nostr key',
        })

  const footerNote = client
    ? t('auth.login.inClientFooter', {
        client,
        defaultValue: `No extension, bunker, or key pasting needed — your keys stay safely inside ${client}.`,
      })
    : t('auth.login.inClientFooterGeneric', {
        defaultValue:
          'No extension, bunker, or key pasting needed — your keys stay safely inside this app.',
      })

  return (
    <div className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <button
        type="button"
        onClick={onConnect}
        disabled={isLoading}
        data-testid="in-client-signer-connect"
        className="w-full rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/15 hover:border-primary/60 active:scale-[0.99] transition-all text-left p-4 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-2.5 py-0.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {readyLabel}
          </span>
          <span className="text-xs text-muted-foreground shrink-0">
            {t('auth.login.oneTap', { defaultValue: 'One tap' })}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/20 text-primary flex items-center justify-center shrink-0">
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Zap className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-base text-foreground leading-tight">{heading}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{subtext}</div>
          </div>
          <ArrowRight className="h-4 w-4 text-primary shrink-0" />
        </div>
      </button>

      {isLoading && <SlowSignerHint client={client} />}

      <p className="text-xs text-center text-muted-foreground leading-relaxed">{footerNote}</p>

      <div className="pt-1 space-y-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full text-muted-foreground"
          onClick={onShowOtherMethods}
          data-testid="in-client-other-methods"
        >
          {t('auth.login.useOtherMethod', { defaultValue: 'Use a different sign-in method' })}
        </Button>

        {onSignup && (
          <div className="text-center text-sm">
            <p className="text-muted-foreground">
              {t('auth.login.noAccount', { defaultValue: "Don't have an account?" })}{' '}
              <button
                type="button"
                onClick={onSignup}
                className="text-primary hover:underline font-medium"
              >
                {t('auth.login.signUp', { defaultValue: 'Sign up' })}
              </button>
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
