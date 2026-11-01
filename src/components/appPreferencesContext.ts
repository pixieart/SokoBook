import { createContext, useContext } from 'react'
import type { Settings } from '../db'

type Language = Settings['language']

export interface PreferencesContextValue {
  language: Language
  largerText: boolean
  hasPin: boolean
  isUnlocked: boolean
  isVaultEnabled: boolean
  dataKey: CryptoKey | undefined
  isReady: boolean
  error: string | null
  chooseLanguage: (language: Language) => Promise<void>
  setLanguage: (language: Language) => Promise<void>
  setLargerText: (enabled: boolean) => Promise<void>
  setPin: (pin: string | undefined) => Promise<void>
  unlock: (pin: string) => Promise<boolean>
  enableVault: (phrase: string) => Promise<void>
  unlockRecoveryKey: (phrase: string) => Promise<boolean>
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function useAppPreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext)
  if (!context) {
    throw new Error('useAppPreferences must be used within AppPreferences.')
  }
  return context
}

export { PreferencesContext }
