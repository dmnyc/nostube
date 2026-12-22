import { useContext, useState } from 'react'
import { KeyRound, UserPlus } from 'lucide-react'
import { AccountsContext } from 'applesauce-react'
import { Button } from '../button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../dialog'
import { useTranslation } from 'react-i18next'
import type { SignerEnvironment } from '@nostube/core/signer-environment'
import { useLoginActions } from '../../hooks/useLoginActions'
import { InClientSignerCard, useSignerEnvironment } from './InClientSignerCard'
import LoginDialog from './LoginDialog'
import SignupDialog from './SignupDialog'

export interface AuthDialogProps {
  isOpen: boolean
  onClose: () => void
  onLogin: () => void
  /** Called once a freshly created account is logged in (host marks onboarding, …). */
  onComplete?: () => void
  /** Relays for the NIP-46 nostrconnect handshake (the web defaults / instance signer relays). */
  relays: string[]
  /** Name the signer app shows for this client (an instance shows its own); defaults to nostube. */
  clientName?: string
  /** Replaces the subtitle, e.g. with why signing in is needed right now. */
  description?: string
  /** Give "Sign in" the same weight as "Create account" (visitors who may already have a key). */
  equalChoices?: boolean
}

type Step = 'choice' | 'login' | 'login-all' | 'signup'

function InClientAuthDialog({
  isOpen,
  onClose,
  onLogin,
  description,
  signerEnv,
  onShowOtherMethods,
  onSignup,
}: {
  isOpen: boolean
  onClose: () => void
  onLogin: () => void
  description?: string
  signerEnv: SignerEnvironment
  onShowOtherMethods: () => void
  onSignup: () => void
}) {
  const { t } = useTranslation()
  const login = useLoginActions()
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConnect = async () => {
    setIsLoading(true)
    setError(null)
    try {
      await login.extension()
      onLogin()
      onClose()
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Extension login failed. Please try again.'
      setError(message)
      console.error('In-client signer login failed:', err)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md p-0 rounded-2xl">
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="text-xl font-semibold text-center">
            {t('auth.entry.title', { defaultValue: 'Welcome to nostube' })}
          </DialogTitle>
          <DialogDescription className="text-center text-muted-foreground mt-2">
            {description ??
              t('auth.entry.subtitle', { defaultValue: 'Choose how you want to continue' })}
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-8">
          <InClientSignerCard
            signerEnv={signerEnv}
            isLoading={isLoading}
            error={error}
            onConnect={handleConnect}
            onShowOtherMethods={onShowOtherMethods}
            onSignup={onSignup}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Entry point for anonymous auth: leads with a one-tap built-in signer CTA
 * inside Nostr client browsers (e.g. Amethyst), or "Create account" / "Sign in"
 * in standalone browsers so visitors pick their intent before seeing the full
 * sign-in method panel.
 */
export function AuthDialog({
  isOpen,
  onClose,
  onLogin,
  onComplete,
  relays,
  clientName,
  description,
  equalChoices = false,
}: AuthDialogProps) {
  const { t } = useTranslation()
  const accountManager = useContext(AccountsContext)
  const signerEnv = useSignerEnvironment(isOpen)
  const [step, setStep] = useState<Step>('choice')

  // Always land back on the choice screen the next time this is opened.
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen)
    if (isOpen) setStep('choice')
  }

  if (step === 'login' || step === 'login-all') {
    return (
      <LoginDialog
        isOpen={isOpen}
        onClose={onClose}
        onLogin={onLogin}
        onSignup={() => setStep('signup')}
        relays={relays}
        clientName={clientName}
        initialShowAllMethods={step === 'login-all'}
      />
    )
  }

  if (step === 'signup') {
    return <SignupDialog isOpen={isOpen} onClose={onClose} onComplete={onComplete} />
  }

  if (signerEnv.collapseAlternativeSigners && accountManager) {
    return (
      <InClientAuthDialog
        isOpen={isOpen}
        onClose={onClose}
        onLogin={onLogin}
        description={description}
        signerEnv={signerEnv}
        onShowOtherMethods={() => setStep('login-all')}
        onSignup={() => setStep('signup')}
      />
    )
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-sm p-0 rounded-2xl">
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="text-xl font-semibold text-center">
            {t('auth.entry.title', { defaultValue: 'Welcome to nostube' })}
          </DialogTitle>
          <DialogDescription className="text-center text-muted-foreground mt-2">
            {description ??
              t('auth.entry.subtitle', { defaultValue: 'Choose how you want to continue' })}
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-8 space-y-3">
          <Button
            variant={equalChoices ? 'outline' : 'default'}
            className="w-full rounded-full py-6"
            onClick={() => setStep('signup')}
            data-testid="auth-entry-create-account"
          >
            <UserPlus className="w-4 h-4 mr-2" />
            {t('auth.entry.createAccount', { defaultValue: 'Create account' })}
          </Button>
          <Button
            variant={equalChoices ? 'outline' : 'secondary'}
            className="w-full rounded-full py-6"
            onClick={() => setStep('login')}
            data-testid="auth-entry-sign-in"
          >
            <KeyRound className="w-4 h-4 mr-2" />
            {t('auth.entry.signIn', { defaultValue: 'Sign in' })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
