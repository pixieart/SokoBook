import { liveQuery } from 'dexie'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { db, repositories } from '../db'
import type { Settings } from '../db'
import {
  clearVaultKey,
  createWrappedDataKey,
  isSealedRecord,
  loadVaultKey,
  saveVaultKey,
  unwrapDataKey,
} from '../db/dataVault'
import { sealExistingRows } from '../db/backupSealing'
import { hashPin, verifyPin } from '../db/pin'
import { checkRecoveryWords } from '../db/recoveryKey'
import { unlockVault } from '../db/protectedDatabase'
import { PreferencesContext } from './appPreferencesContext'

type Language = Settings['language']

export function AppPreferences({ children }: { children: ReactNode }) {
  const { i18n, t } = useTranslation()
  const [settings, setSettings] = useState<Settings | undefined>()
  const [isReady, setIsReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [language, setCurrentLanguage] = useState<Language>('en')
  const [largerText, setCurrentLargerText] = useState(false)
  const [isUnlocked, setIsUnlocked] = useState(true)
  const [pinError, setPinError] = useState<string | null>(null)
  const [isVaultReady, setIsVaultReady] = useState(false)
  const [isVaultEnabled, setIsVaultEnabled] = useState(false)
  const [dataKey, setDataKey] = useState<CryptoKey | undefined>()
  const [vaultError, setVaultError] = useState<string | null>(null)
  const [vaultLoadError, setVaultLoadError] = useState<string | null>(null)
  const previousPin = useRef<string | undefined>(undefined)
  const hasLoadedSettings = useRef(false)

  useEffect(() => {
    let cancelled = false
    void loadVaultKey()
      .then(async (wrapped) => {
        if (cancelled) return
        let hasSealedRecords = false
        if (!wrapped) {
          for (const table of db.tables) {
            if (table.name === 'settings') continue
            const rows = (await table
              .toCollection()
              .raw()
              .limit(1)
              .toArray()) as unknown[]
            if (rows.some(isSealedRecord)) {
              hasSealedRecords = true
              break
            }
          }
        }
        if (cancelled) return
        setIsVaultEnabled(Boolean(wrapped) || hasSealedRecords)
        setIsVaultReady(true)
      })
      .catch(() => {
        if (cancelled) return
        setVaultLoadError(i18n.t('settings.vaultLoadError'))
        setIsVaultReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [i18n])

  useEffect(() => {
    const subscription = liveQuery(() => repositories.listSettings()).subscribe(
      {
        next: (records) => {
          const nextSettings = records[0]
          setSettings(nextSettings)
          const nextLanguage = nextSettings?.language ?? 'en'
          setCurrentLanguage(nextLanguage)
          setCurrentLargerText(nextSettings?.largerText ?? false)
          if (
            !hasLoadedSettings.current ||
            previousPin.current !== nextSettings?.pin
          ) {
            setIsUnlocked(!nextSettings?.pin)
            previousPin.current = nextSettings?.pin
            hasLoadedSettings.current = true
          }
          if (i18n.language !== nextLanguage) {
            void i18n.changeLanguage(nextLanguage)
          }
          setIsReady(true)
          setError(null)
        },
        error: () => {
          setError(i18n.t('settings.loadError'))
          setIsReady(true)
        },
      },
    )
    return () => subscription.unsubscribe()
  }, [i18n])

  useEffect(() => {
    document.documentElement.lang = language === 'sw' ? 'sw-KE' : 'en-KE'
    document.documentElement.classList.toggle('large-text', largerText)
  }, [language, largerText])

  async function persist(
    changes: Partial<Settings>,
    initialLanguage?: Language,
  ) {
    setError(null)
    try {
      if (settings) {
        await repositories.updateSettings(changes)
      } else {
        await repositories.createSettings({
          language: initialLanguage ?? language,
          ...changes,
        })
      }
      if (initialLanguage) {
        setCurrentLanguage(initialLanguage)
        await i18n.changeLanguage(initialLanguage)
      }
    } catch (cause) {
      setError(t('settings.saveError'))
      throw cause
    }
  }

  async function chooseLanguage(nextLanguage: Language) {
    await persist({ largerText: false }, nextLanguage)
  }

  async function setLanguage(nextLanguage: Language) {
    if (settings?.language === nextLanguage) return
    await persist({ language: nextLanguage })
    setCurrentLanguage(nextLanguage)
    await i18n.changeLanguage(nextLanguage)
  }

  async function setLargerText(enabled: boolean) {
    if ((settings?.largerText ?? false) === enabled) return
    await persist({ largerText: enabled })
    setCurrentLargerText(enabled)
  }

  async function setPin(pin: string | undefined) {
    await persist({ pin: pin ? await hashPin(pin) : undefined })
  }

  async function unlock(pin: string): Promise<boolean> {
    if (!settings?.pin) {
      setIsUnlocked(true)
      return true
    }
    try {
      const matches = await verifyPin(pin, settings.pin)
      if (matches) {
        setIsUnlocked(true)
        setPinError(null)
      } else {
        setPinError(t('settings.pinIncorrect'))
      }
      return matches
    } catch {
      setPinError(t('settings.pinInvalid'))
      return false
    }
  }

  async function enableVault(phrase: string): Promise<void> {
    const checked = checkRecoveryWords(phrase)
    if (!checked.ok) throw new Error(t('settings.recoveryInvalid'))
    const normalizedPhrase = checked.words.join(' ')
    const { wrapped, dataKey: nextDataKey } =
      await createWrappedDataKey(normalizedPhrase)
    await saveVaultKey(wrapped)
    try {
      await sealExistingRows(db, nextDataKey)
      await unlockVault(nextDataKey, db)
    } catch (cause) {
      await clearVaultKey()
      throw cause
    }
    setDataKey(nextDataKey)
    setIsVaultEnabled(true)
    setVaultError(null)
  }

  async function unlockRecoveryKey(phrase: string): Promise<boolean> {
    setVaultError(null)
    const checked = checkRecoveryWords(phrase)
    if (!checked.ok) {
      setVaultError(t('settings.recoveryInvalid'))
      return false
    }
    try {
      const wrapped = await loadVaultKey()
      if (!wrapped) {
        setVaultError(t('settings.recoveryMissing'))
        return false
      }
      const nextDataKey = await unwrapDataKey(checked.words.join(' '), wrapped)
      if (!nextDataKey) {
        setVaultError(t('settings.recoveryIncorrect'))
        return false
      }
      await sealExistingRows(db, nextDataKey)
      await unlockVault(nextDataKey, db)
      setDataKey(nextDataKey)
      setIsVaultEnabled(true)
      return true
    } catch {
      setVaultError(t('settings.vaultUnlockError'))
      return false
    }
  }

  if (!isReady || !isVaultReady) {
    return (
      <p className="p-6" role="status">
        {i18n.t('app.loading')}
      </p>
    )
  }

  if (vaultLoadError) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-8">
        <section className="w-full space-y-4 rounded-2xl bg-surface p-6">
          <h1 className="text-xl font-bold">{t('settings.recoveryTitle')}</h1>
          <p role="alert" className="text-danger-text">
            {vaultLoadError}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-12 w-full rounded-xl bg-brand-500 px-4 font-semibold text-white"
          >
            {t('settings.retry')}
          </button>
        </section>
      </main>
    )
  }

  return (
    <PreferencesContext.Provider
      value={{
        language,
        largerText,
        hasPin: Boolean(settings?.pin),
        isUnlocked,
        isVaultEnabled,
        dataKey,
        isReady: isReady && isVaultReady,
        error,
        chooseLanguage,
        setLanguage,
        setLargerText,
        setPin,
        unlock,
        enableVault,
        unlockRecoveryKey,
      }}
    >
      {isVaultEnabled && !dataKey ? (
        <RecoveryUnlockScreen error={vaultError} onUnlock={unlockRecoveryKey} />
      ) : !settings ? (
        <FirstLanguageChoice onChoose={chooseLanguage} />
      ) : settings.pin && !isUnlocked ? (
        <PinLockScreen error={pinError} onUnlock={unlock} />
      ) : (
        children
      )}
    </PreferencesContext.Provider>
  )
}

function RecoveryUnlockScreen({
  error,
  onUnlock,
}: {
  error: string | null
  onUnlock: (phrase: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [phrase, setPhrase] = useState('')
  const [isChecking, setIsChecking] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsChecking(true)
    try {
      if (await onUnlock(phrase)) setPhrase('')
    } finally {
      setIsChecking(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-8">
      <form
        onSubmit={(event) => void submit(event)}
        className="w-full space-y-5 rounded-2xl bg-surface p-6"
      >
        <p className="font-semibold text-brand-500">
          Soko Book · Jua faida yako
        </p>
        <h1 className="text-2xl font-bold">{t('settings.recoveryTitle')}</h1>
        <p className="text-muted">{t('settings.recoveryUnlockHelp')}</p>
        <label className="block font-medium">
          {t('settings.recoveryInputLabel')}
          <textarea
            value={phrase}
            onChange={(event) => setPhrase(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            rows={5}
            className="mt-1 min-h-32 w-full rounded-xl border border-line-strong px-3 py-2 font-normal"
            required
          />
        </label>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-danger-surface p-3 text-danger-text"
          >
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={isChecking || phrase.trim().length === 0}
          className="min-h-14 w-full rounded-xl bg-brand-500 px-4 font-bold text-white disabled:opacity-50"
        >
          {isChecking
            ? t('settings.checkingRecoveryKey')
            : t('settings.unlockWithRecoveryKey')}
        </button>
      </form>
    </main>
  )
}

function PinLockScreen({
  error,
  onUnlock,
}: {
  error: string | null
  onUnlock: (pin: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [pin, setPin] = useState('')
  const [isChecking, setIsChecking] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsChecking(true)
    try {
      await onUnlock(pin)
      setPin('')
    } finally {
      setIsChecking(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-8">
      <form
        onSubmit={(event) => void submit(event)}
        className="w-full space-y-5 rounded-2xl bg-surface p-6"
      >
        <p className="font-semibold text-brand-500">
          Soko Book · Jua faida yako
        </p>
        <h1 className="text-2xl font-bold">{t('settings.unlockTitle')}</h1>
        <label className="block font-medium">
          {t('settings.pinLabel')}
          <input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            pattern="[0-9]{4,6}"
            maxLength={6}
            value={pin}
            onChange={(event) =>
              setPin(event.target.value.replace(/\D/g, '').slice(0, 6))
            }
            className="mt-1 min-h-12 w-full rounded-xl border border-line-strong px-3 text-lg tracking-[0.4em]"
            required
          />
        </label>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-danger-surface p-3 text-danger-text"
          >
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={isChecking || pin.length < 4}
          className="min-h-14 w-full rounded-xl bg-brand-500 px-4 font-bold text-white disabled:opacity-50"
        >
          {isChecking ? t('settings.checkingPin') : t('settings.unlock')}
        </button>
      </form>
    </main>
  )
}

function FirstLanguageChoice({
  onChoose,
}: {
  onChoose: (language: Language) => Promise<void>
}) {
  const { t } = useTranslation()
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(language: Language) {
    setIsSaving(true)
    setError(null)
    try {
      await onChoose(language)
    } catch {
      setError(t('settings.saveError'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-8">
      <section className="w-full space-y-5 rounded-2xl bg-surface p-6">
        <p className="font-semibold text-brand-500">
          Soko Book · Jua faida yako
        </p>
        <h1 className="text-2xl font-bold">{t('language.chooseTitle')}</h1>
        <p className="text-muted">{t('language.chooseHelp')}</p>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-danger-surface p-3 text-danger-text"
          >
            {error}
          </p>
        )}
        <div className="grid gap-3">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void choose('en')}
            className="min-h-14 rounded-xl bg-brand-500 px-4 font-bold text-white disabled:opacity-50"
          >
            {t('language.english')}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void choose('sw')}
            className="min-h-14 rounded-xl border-2 border-brand-500 px-4 font-bold text-brand-500 disabled:opacity-50"
          >
            {t('language.swahili')}
          </button>
        </div>
      </section>
    </main>
  )
}
