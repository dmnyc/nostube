// NOTE: This file is stable and usually should not be modified.
// It is important that all functionality in this file is preserved, and should only be modified if explicitly requested.

import {
  ChevronDown,
  KeyRound,
  ListVideo,
  LogOut,
  Radio,
  Settings,
  Shield,
  Upload,
  User,
  UserPlus,
  Zap,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@nostube/widgets/components/dropdown-menu'
import { UserAvatar } from '@nostube/widgets/components/UserAvatar'
import { useNavigate } from 'react-router-dom'
import { useAccountManager, useActiveAccount } from 'applesauce-react/hooks'
import { useProfile, removeAccountFromStorage, saveActiveAccount } from '@/hooks'
import { getDisplayName } from 'applesauce-core/helpers'
import type { IAccount } from 'applesauce-accounts'
import {
  ExtensionAccount,
  NostrConnectAccount,
  PrivateKeyAccount,
} from 'applesauce-accounts/accounts'
import { detectSignerEnvironment, type SignerEnvironment } from '@nostube/core/signer-environment'
import { WalletMenuItem } from './WalletMenuItem'
import { Button } from '@nostube/widgets/components/button'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { buildProfileUrlFromPubkey } from '@/lib/nprofile'

function getConnectedSignerInfo(
  account: IAccount,
  t: TFunction,
  signerEnv: SignerEnvironment
): { label: string; Icon: typeof Shield } {
  if (account instanceof ExtensionAccount || account.type === 'extension') {
    if (signerEnv.isInClientBrowser && signerEnv.clientName) {
      return {
        label: t('auth.account.signerClient', {
          client: signerEnv.clientName,
          defaultValue: `${signerEnv.clientName} (NIP-07)`,
        }),
        Icon: Zap,
      }
    }
    if (signerEnv.isInClientBrowser) {
      return {
        label: t('auth.account.signerBuiltIn', { defaultValue: 'Built-in signer (NIP-07)' }),
        Icon: Zap,
      }
    }
    if (signerEnv.extensionName) {
      return {
        label: t('auth.account.signerClient', {
          client: signerEnv.extensionName,
          defaultValue: `${signerEnv.extensionName} (NIP-07)`,
        }),
        Icon: Shield,
      }
    }
    if (signerEnv.isSafari && signerEnv.hasNip07) {
      return {
        label: t('auth.account.signerSafariExtension', {
          defaultValue: 'Safari extension (NIP-07)',
        }),
        Icon: Shield,
      }
    }
    return {
      label: t('auth.account.signerExtension', { defaultValue: 'Extension (NIP-07)' }),
      Icon: Shield,
    }
  }

  if (account instanceof NostrConnectAccount || account.type === 'nostr-connect') {
    return {
      label: t('auth.account.signerBunker', { defaultValue: 'Remote signer (NIP-46)' }),
      Icon: Radio,
    }
  }

  if (account instanceof PrivateKeyAccount || account.type === 'nsec') {
    return {
      label: t('auth.account.signerNsec', { defaultValue: 'Secret key (nsec)' }),
      Icon: KeyRound,
    }
  }

  return {
    label: account.type || t('auth.account.signerUnknown', { defaultValue: 'Unknown signer' }),
    Icon: KeyRound,
  }
}

function AccountSwitchItem({
  account,
  signerEnv,
  onClick,
}: {
  account: IAccount
  signerEnv: SignerEnvironment
  onClick: () => void
}) {
  const { t } = useTranslation()
  const accountProfile = useProfile({ pubkey: account.pubkey })
  const displayName = getDisplayName(accountProfile)
  const { label: signerLabel } = getConnectedSignerInfo(account, t, signerEnv)

  return (
    <DropdownMenuItem
      onClick={onClick}
      className="flex items-center gap-2 cursor-pointer p-2 rounded-md"
    >
      <UserAvatar
        picture={accountProfile?.picture as string}
        pubkey={account.pubkey}
        name={displayName || undefined}
        className="w-8 h-8"
      />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{displayName || account.pubkey.slice(0, 8)}</p>
        <p className="text-xs text-muted-foreground truncate">{signerLabel}</p>
      </div>
    </DropdownMenuItem>
  )
}

export function AccountSwitcher({ onAddAccount }: { onAddAccount?: () => void }) {
  const { t } = useTranslation()
  const activeAccount = useActiveAccount()
  const accountManager = useAccountManager()
  const profile = useProfile(activeAccount ? { pubkey: activeAccount?.pubkey } : undefined)
  const navigate = useNavigate()

  if (!activeAccount || !accountManager) return null

  const signerEnv = detectSignerEnvironment()
  const { label: signerLabel, Icon: SignerIcon } = getConnectedSignerInfo(
    activeAccount,
    t,
    signerEnv
  )

  // Get all accounts for switching
  const allAccounts = accountManager.accounts || []
  const otherAccounts = allAccounts.filter(acc => acc.pubkey !== activeAccount.pubkey)

  const handleSwitchAccount = (account: typeof activeAccount) => {
    if (!account || !accountManager) return
    accountManager.setActive(account)
    saveActiveAccount(account.pubkey)
  }

  const handleRemoveAccount = (account: typeof activeAccount) => {
    if (account && accountManager) {
      accountManager.removeAccount(account)
      removeAccountFromStorage(account.pubkey)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost">
            <UserAvatar
              picture={profile?.picture as string}
              pubkey={activeAccount?.pubkey}
              name={getDisplayName(profile) || undefined}
              className="w-8 h-8"
            />
            <div className="flex-1 text-left hidden md:block truncate">
              <p className="font-medium text-sm truncate">{getDisplayName(profile)}</p>
            </div>
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-60 p-2 animate-scale-in">
          <div
            className="flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground"
            data-testid="connected-signer-info"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            <SignerIcon className="w-3.5 h-3.5 shrink-0 text-foreground/70" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] leading-none text-muted-foreground">
                {t('auth.account.signer', { defaultValue: 'Signer' })}
              </p>
              <p className="text-xs font-medium text-foreground truncate mt-0.5">{signerLabel}</p>
            </div>
          </div>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => navigate(buildProfileUrlFromPubkey(activeAccount.pubkey))}
            className="flex items-center gap-2 cursor-pointer p-2 rounded-md"
          >
            <User className="w-4 h-4" />
            <span>{t('auth.account.profile')}</span>
          </DropdownMenuItem>

          <WalletMenuItem />

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => navigate('/playlists')}
            className="flex items-center gap-2 cursor-pointer p-2 rounded-md"
          >
            <ListVideo className="w-4 h-4" />
            <span>{t('auth.account.playlists')}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => navigate('/upload')}
            className="flex items-center gap-2 cursor-pointer p-2 rounded-md lg:hidden"
          >
            <Upload className="w-4 h-4" />
            <span>{t('header.upload')}</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => navigate('/settings')}
            className="flex items-center gap-2 cursor-pointer p-2 rounded-md"
          >
            <Settings className="w-4 h-4" />
            <span>{t('settings.title')}</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          {otherAccounts.length > 0 && (
            <>
              <div className="font-medium text-sm px-2 py-1.5">
                {t('auth.account.switchAccount')}
              </div>
              {otherAccounts.map(account => (
                <AccountSwitchItem
                  key={account.pubkey}
                  account={account}
                  signerEnv={signerEnv}
                  onClick={() => handleSwitchAccount(account)}
                />
              ))}
            </>
          )}

          {onAddAccount && (
            <DropdownMenuItem
              onClick={onAddAccount}
              className="flex items-center gap-2 cursor-pointer p-2 rounded-md"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add account</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuItem
            onClick={() => {
              handleRemoveAccount(activeAccount)
              // If there are other accounts, switch to the first one
              if (otherAccounts.length > 0 && accountManager) {
                accountManager.setActive(otherAccounts[0])
                saveActiveAccount(otherAccounts[0].pubkey)
              } else {
                saveActiveAccount(null)
              }
            }}
            className="flex items-center gap-2 cursor-pointer p-2 rounded-md text-red-500 focus:text-red-500"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('auth.account.logout')}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
