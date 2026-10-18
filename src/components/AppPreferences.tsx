import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { repositories } from '../db'
import type { Settings } from '../db'
import { PreferencesContext } from './appPreferencesContext'

type Language = Settings['language']

export function AppPreferences({ children }: { children: ReactNode }) {
  const { i18n, t } = useTranslation()
  const [settings, setSettings] = useState<Settings | undefined>()
  const [isReady, setIsReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [language, setCurrentLanguage] = useState<Language>('en')
  const [largerText, setCurrentLargerText] = useState(false)

  useEffect(() => {
    const subscription = liveQuery(() => repositories.listSettings()).subscribe(
      {
        next: (records) => {
          const nextSettings = records[0]
          setSettings(nextSettings)
          const nextLanguage = nextSettings?.language ?? 'en'
          setCurrentLanguage(nextLanguage)
          setCurrentLargerText(nextSettings?.largerText ?? false)
          void i18n.changeLanguage(nextLanguage)
          setIsReady(true)
          setError(null)
        },
        error: () => {
          setError(t('settings.loadError'))
          setIsReady(true)
        },
      },
    )
    return () => subscription.unsubscribe()
  }, [i18n, t])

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

  if (!isReady) {
    return (
      <p className="p-6" role="status">
        {i18n.t('app.loading')}
      </p>
    )
  }

  return (
    <PreferencesContext.Provider
      value={{
        language,
        largerText,
        isReady,
        error,
        chooseLanguage,
        setLanguage,
        setLargerText,
      }}
    >
      {!settings ? <FirstLanguageChoice onChoose={chooseLanguage} /> : children}
    </PreferencesContext.Provider>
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
      <section className="w-full space-y-5 rounded-2xl bg-white p-6">
        <p className="font-semibold text-[#087f4b]">
          Soko Book · Jua faida yako
        </p>
        <h1 className="text-2xl font-bold">{t('language.chooseTitle')}</h1>
        <p className="text-[#5d6e62]">{t('language.chooseHelp')}</p>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#fff0e6] p-3 text-[#8a3d00]"
          >
            {error}
          </p>
        )}
        <div className="grid gap-3">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void choose('en')}
            className="min-h-14 rounded-xl bg-[#087f4b] px-4 font-bold text-white disabled:opacity-50"
          >
            {t('language.english')}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void choose('sw')}
            className="min-h-14 rounded-xl border-2 border-[#087f4b] px-4 font-bold text-[#087f4b] disabled:opacity-50"
          >
            {t('language.swahili')}
          </button>
        </div>
      </section>
    </main>
  )
}
