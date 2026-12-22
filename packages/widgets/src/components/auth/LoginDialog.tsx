// NOTE: This file is stable and usually should not be modified.
// It is important that all functionality in this file is preserved, and should only be modified if explicitly requested.

import React, { useRef, useState, useCallback } from 'react'
import {
  Shield,
  Upload,
  AlertCircle,
  AlertTriangle,
  Check,
  QrCode,
  ExternalLink,
} from 'lucide-react'
import { Button } from '../button'
import { Input } from '../input'
import { Badge } from '../badge'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../tabs'
import { Alert, AlertDescription } from '../alert'
import { useLoginActions } from '../../hooks/useLoginActions'
import { useTranslation } from 'react-i18next'
import { QRCodeLogin } from './QRCodeLogin'
import { InClientSignerCard, useSignerEnvironment } from './InClientSignerCard'
import { isNip05 } from '@nostube/core/nip05-bunker'
import { isNcryptsec } from '@nostube/core/nip49'

interface LoginDialogProps {
  isOpen: boolean
  onClose: () => void
  onLogin: () => void
  onSignup?: () => void
  /** Relays for the NIP-46 nostrconnect handshake. */
  relays: string[]
  /** Name the signer app shows for this client; defaults to nostube. */
  clientName?: string
  /** Skip the collapsed one-tap in-client signer card and show all sign-in tabs immediately. */
  initialShowAllMethods?: boolean
}

const LoginDialog: React.FC<LoginDialogProps> = ({
  isOpen,
  onClose,
  onLogin,
  onSignup,
  relays,
  clientName,
  initialShowAllMethods = false,
}) => {
  const { t } = useTranslation()
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [keyInput, setKeyInput] = useState('')
  const [keyPassword, setKeyPassword] = useState('')
  const [bunkerUri, setBunkerUri] = useState(
    () => localStorage.getItem('nostube:last-bunker') || ''
  )
  const [authUrl, setAuthUrl] = useState<string | null>(null)
  const [showAllMethods, setShowAllMethods] = useState(initialShowAllMethods)
  const [manualTab, setManualTab] = useState<string | null>(null)
  const [prevOpen, setPrevOpen] = useState(isOpen)
  const [prevInitialShowAll, setPrevInitialShowAll] = useState(initialShowAllMethods)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const login = useLoginActions()
  const isEncryptedKey = isNcryptsec(keyInput)
  const signerEnv = useSignerEnvironment(isOpen)
  const hasNostrExtension = signerEnv.hasNip07
  const isIncompatibleExtension = signerEnv.hasWindowNostr && !hasNostrExtension
  const detectedExtensionName = signerEnv.extensionName
  const { capabilities } = signerEnv
  const showCollapsedInClient = signerEnv.collapseAlternativeSigners && !showAllMethods

  // Reset tab selection and collapsed in-client state each time the dialog opens fresh.
  if (prevOpen !== isOpen || prevInitialShowAll !== initialShowAllMethods) {
    setPrevOpen(isOpen)
    setPrevInitialShowAll(initialShowAllMethods)
    if (isOpen) {
      setManualTab(null)
      setShowAllMethods(initialShowAllMethods)
      setError(null)
    }
  }

  // Recommend the detected NIP-07 extension or built-in signer by default on both
  // desktop and mobile (e.g. Sidecar on desktop, Nostr Build Shack on mobile Safari)
  // without removing or hiding any other tab, and without overriding a tab the user
  // already picked manually.
  const activeTab = manualTab ?? (hasNostrExtension ? 'extension' : 'qr')

  const handleTabChange = (value: string) => {
    setManualTab(value)
    setError(null)
  }

  const handleBunkerAuth = useCallback(async (url: string) => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    if (!isIOS) {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
    setAuthUrl(url)
  }, [])

  const handleExtensionLogin = async () => {
    setIsLoading(true)
    setError(null)

    try {
      await login.extension()
      onLogin()
      onClose()
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Extension login failed. Please try again.'
      setError(errorMessage)
      console.error('Extension login failed:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleKeyLogin = async () => {
    const trimmedKey = keyInput.trim()
    if (!trimmedKey) {
      setError('Please enter your Nostr key')
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      if (isNcryptsec(trimmedKey)) {
        await login.ncryptsec(trimmedKey, keyPassword)
      } else {
        await login.nsec(trimmedKey)
      }
      setKeyInput('')
      setKeyPassword('')
      onLogin()
      onClose()
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Key login failed. Please check your key and try again.'
      setError(errorMessage)
      console.error('Key login failed:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const isBunkerInputValid = (value: string): boolean => {
    const trimmed = value.trim()
    return trimmed.startsWith('bunker://') || isNip05(trimmed)
  }

  const handleBunkerLogin = async () => {
    if (!bunkerUri.trim()) {
      setError('Please enter a bunker URI or NIP-05 address')
      return
    }

    if (!isBunkerInputValid(bunkerUri)) {
      setError(t('auth.login.bunkerInputError'))
      return
    }

    setIsLoading(true)
    setError(null)
    setAuthUrl(null)

    try {
      await login.bunker(bunkerUri, { onAuth: handleBunkerAuth, clientName })
      localStorage.setItem('nostube:last-bunker', bunkerUri.trim())
      setAuthUrl(null)
      onLogin()
      onClose()
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Bunker login failed. Please check your input and try again.'
      setError(errorMessage)
      setAuthUrl(null)
      console.error('Bunker login failed:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = event => {
      const content = event.target?.result as string
      setKeyInput(content.trim())
    }
    reader.readAsText(file)
  }

  const handleSignupClick = () => {
    onClose()
    if (onSignup) {
      onSignup()
    }
  }

  const extensionTabLabel = signerEnv.isInClientBrowser
    ? (signerEnv.clientName ?? t('auth.login.builtInSignerTab', 'Signer'))
    : (detectedExtensionName ?? t('auth.login.extension'))

  const extensionButtonLabel = isLoading
    ? t('auth.login.loggingIn')
    : signerEnv.isInClientBrowser && signerEnv.clientName
      ? t('auth.login.signInWithClient', {
          client: signerEnv.clientName,
          defaultValue: `Sign in with ${signerEnv.clientName}`,
        })
      : signerEnv.isInClientBrowser
        ? t('auth.login.signInWithBuiltInSigner', 'Built-in Nostr Signer')
        : detectedExtensionName
          ? t('auth.login.loginWithNamedExtension', {
              extension: detectedExtensionName,
              defaultValue: `Login with ${detectedExtensionName}`,
            })
          : t('auth.login.loginWithExtension')

  const extensionDescription =
    signerEnv.isInClientBrowser && signerEnv.clientName
      ? t('auth.login.inClientTapDescription', {
          client: signerEnv.clientName,
          defaultValue: `Tap to approve with your ${signerEnv.clientName} key`,
        })
      : detectedExtensionName
        ? t('auth.login.extensionDescriptionNamed', {
            extension: detectedExtensionName,
            defaultValue: `Login with one click using ${detectedExtensionName}`,
          })
        : t('auth.login.extensionDescription')

  const detectedExtensionStatus = detectedExtensionName
    ? t('auth.login.extensionDetectedNamed', {
        extension: detectedExtensionName,
        defaultValue: `${detectedExtensionName} detected`,
      })
    : signerEnv.isSafari
      ? t('auth.login.safariExtensionDetected', {
          defaultValue: 'Safari NIP-07 extension detected',
        })
      : t('auth.login.extensionDetected', {
          defaultValue: 'Browser extension detected',
        })

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-lg p-0 rounded-2xl">
        <DialogHeader className="px-6 pt-6 pb-0 relative">
          <DialogTitle className="text-xl font-semibold text-center">
            {t('auth.login.title')}
          </DialogTitle>
          <DialogDescription className="text-center text-muted-foreground mt-2">
            {t('auth.login.subtitle')}
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-8 space-y-6">
          {showCollapsedInClient ? (
            <InClientSignerCard
              signerEnv={signerEnv}
              isLoading={isLoading}
              error={error}
              onConnect={handleExtensionLogin}
              onShowOtherMethods={() => {
                setError(null)
                setShowAllMethods(true)
              }}
              onSignup={onSignup ? handleSignupClick : undefined}
            />
          ) : (
            <>
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <Tabs value={activeTab} className="w-full" onValueChange={handleTabChange}>
                <TabsList className="grid h-auto mb-6 grid-cols-2 sm:grid-cols-4">
                  <TabsTrigger value="qr" className="min-h-11 min-w-0 gap-1 text-xs sm:text-sm">
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t('auth.login.qr', 'QR')}</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="extension"
                    className="min-h-11 min-w-0 gap-1.5 text-xs sm:text-sm"
                  >
                    {hasNostrExtension && (
                      <span
                        className="h-2 w-2 rounded-full bg-emerald-500 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{extensionTabLabel}</span>
                  </TabsTrigger>
                  <TabsTrigger value="protected" className="min-h-11 min-w-0 text-xs sm:text-sm">
                    <span className="truncate">{t('auth.login.protectedKey', 'Secret Key')}</span>
                  </TabsTrigger>
                  <TabsTrigger value="bunker" className="min-h-11 min-w-0 text-xs sm:text-sm">
                    <span className="truncate">{t('auth.login.bunker')}</span>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="qr" className="space-y-4">
                  <QRCodeLogin
                    onLogin={() => {
                      onLogin()
                      onClose()
                    }}
                    onError={setError}
                    isMobile={signerEnv.isMobile}
                    relays={relays}
                    clientName={clientName}
                  />
                </TabsContent>

                <TabsContent value="extension" className="space-y-4">
                  <div className="text-center p-4 rounded-lg bg-card space-y-4">
                    {hasNostrExtension && (
                      <div
                        className="flex flex-wrap items-center justify-center gap-2"
                        data-testid="extension-detected-status"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-2.5 py-0.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          {detectedExtensionStatus}
                        </span>
                        <Badge variant="secondary" className="px-2 py-0.5 text-[11px] leading-4">
                          {t('auth.login.recommended', 'Recommended')}
                        </Badge>
                      </div>
                    )}

                    {isIncompatibleExtension && (
                      <div
                        className="flex items-center justify-center"
                        data-testid="extension-incompatible-status"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded-full px-2.5 py-0.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t('auth.login.extensionIncompatibleBadge', {
                            defaultValue: 'Incompatible extension',
                          })}
                        </span>
                      </div>
                    )}

                    <div>
                      <Shield className="w-12 h-12 mx-auto mb-3 text-primary" />
                      <p className="text-sm">{extensionDescription}</p>
                    </div>

                    {hasNostrExtension && (
                      <div className="space-y-2" data-testid="extension-capabilities">
                        <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 px-2 py-0.5">
                            <Check className="w-3 h-3" />
                            {t('auth.login.capabilityNip07', { defaultValue: 'NIP-07 Signing' })}
                          </span>
                          <span
                            className={
                              capabilities.nip44
                                ? 'inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 px-2 py-0.5'
                                : 'inline-flex items-center gap-1 rounded-full bg-muted text-muted-foreground border border-border px-2 py-0.5'
                            }
                          >
                            {capabilities.nip44 && <Check className="w-3 h-3" />}
                            {t('auth.login.capabilityNip44', { defaultValue: 'NIP-44' })}
                          </span>
                          {capabilities.nip04 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 px-2 py-0.5">
                              <Check className="w-3 h-3" />
                              {t('auth.login.capabilityNip04', { defaultValue: 'NIP-04' })}
                            </span>
                          )}
                        </div>
                        {!capabilities.nip44 && (
                          <p className="text-xs text-muted-foreground">
                            {t('auth.login.nip44MissingNote', {
                              defaultValue:
                                'Signing in and posting work. Private playlists and drafts require NIP-44 support.',
                            })}
                          </p>
                        )}
                      </div>
                    )}

                    {isIncompatibleExtension && (
                      <p className="text-sm text-muted-foreground">
                        {t('auth.login.extensionIncompatible', {
                          defaultValue:
                            'A signing extension was found, but it is missing required NIP-07 methods (getPublicKey and signEvent). Update or enable your extension, or choose another login method.',
                        })}
                      </p>
                    )}

                    {!hasNostrExtension && !isIncompatibleExtension && (
                      <p className="text-sm text-muted-foreground">
                        {signerEnv.isMobile
                          ? t('auth.login.noExtensionMobile')
                          : t('auth.login.noExtension')}
                      </p>
                    )}

                    <Button
                      className="w-full rounded-full py-6"
                      onClick={handleExtensionLogin}
                      disabled={isLoading || isIncompatibleExtension}
                    >
                      {extensionButtonLabel}
                    </Button>
                  </div>
                </TabsContent>

                <TabsContent value="protected" className="space-y-4">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label
                        htmlFor="nostr-key"
                        className="text-sm font-medium text-gray-700 dark:text-gray-400"
                      >
                        {t('auth.login.enterProtectedKey', 'Nostr key')}
                      </label>
                      <Input
                        id="nostr-key"
                        value={keyInput}
                        onChange={e => setKeyInput(e.target.value)}
                        className="rounded-lg focus-visible:ring-primary"
                        placeholder={t('auth.login.keyPlaceholder', 'ncryptsec1... or nsec1...')}
                      />
                    </div>

                    {isEncryptedKey && (
                      <div className="space-y-2">
                        <label
                          htmlFor="ncryptsec-password"
                          className="text-sm font-medium text-gray-700 dark:text-gray-400"
                        >
                          {t('auth.login.protectedKeyPassword', 'Backup password')}
                        </label>
                        <Input
                          id="ncryptsec-password"
                          type="password"
                          value={keyPassword}
                          onChange={e => setKeyPassword(e.target.value)}
                          className="rounded-lg focus-visible:ring-primary"
                          placeholder={t('auth.login.protectedKeyPassword', 'Backup password')}
                        />
                      </div>
                    )}

                    <div className="text-center">
                      <p className="text-sm mb-2">{t('auth.login.uploadKeyFile')}</p>
                      <input
                        type="file"
                        accept=".txt"
                        className="hidden"
                        ref={fileInputRef}
                        onChange={handleFileUpload}
                      />
                      <Button
                        variant="secondary"
                        className="w-full"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="w-4 h-4 mr-2" />
                        {t('auth.login.uploadProtectedKeyFile', 'Upload key file')}
                      </Button>
                    </div>

                    <Button
                      className="w-full rounded-full py-6 mt-4"
                      onClick={handleKeyLogin}
                      disabled={isLoading || !keyInput.trim() || (isEncryptedKey && !keyPassword)}
                    >
                      {isLoading
                        ? t('auth.login.verifying')
                        : t('auth.login.loginWithProtectedKey', 'Continue with key')}
                    </Button>
                  </div>
                </TabsContent>

                <TabsContent value="bunker" className="space-y-4">
                  <div className="space-y-2">
                    <label
                      htmlFor="bunkerUri"
                      className="text-sm font-medium text-gray-700 dark:text-gray-400"
                    >
                      {t('auth.login.bunkerInputLabel')}
                    </label>
                    <Input
                      id="bunkerUri"
                      value={bunkerUri}
                      onChange={e => setBunkerUri(e.target.value)}
                      className="rounded-lg border-gray-300 dark:border-gray-700 focus-visible:ring-primary"
                      placeholder={t('auth.login.bunkerPlaceholder')}
                    />
                    {bunkerUri && !isBunkerInputValid(bunkerUri) && (
                      <p className="text-red-500 text-xs">{t('auth.login.bunkerInputError')}</p>
                    )}
                  </div>

                  {authUrl && (
                    <Alert>
                      <ExternalLink className="h-4 w-4" />
                      <AlertDescription className="space-y-2">
                        <p>
                          {t(
                            'auth.login.authRequired',
                            'Authorization required. Tap below to approve the connection:'
                          )}
                        </p>
                        <a
                          href={authUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block"
                        >
                          <Button type="button" variant="secondary" className="w-full">
                            <ExternalLink className="w-4 h-4 mr-2" />
                            {t('auth.login.openAuth', 'Open Authorization')}
                          </Button>
                        </a>
                      </AlertDescription>
                    </Alert>
                  )}

                  <Button
                    className="w-full rounded-full py-6"
                    onClick={handleBunkerLogin}
                    disabled={isLoading || !bunkerUri.trim() || !isBunkerInputValid(bunkerUri)}
                  >
                    {isLoading ? t('auth.login.connecting') : t('auth.login.loginWithBunker')}
                  </Button>
                </TabsContent>
              </Tabs>

              {onSignup && (
                <div className="text-center text-sm">
                  <p className="text-gray-600 dark:text-gray-400">
                    {t('auth.login.noAccount')}{' '}
                    <button
                      onClick={handleSignupClick}
                      className="text-primary hover:underline font-medium"
                    >
                      {t('auth.login.signUp')}
                    </button>
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default LoginDialog
