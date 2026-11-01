import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackLink } from './BackLink'
import { useAppPreferences } from './appPreferencesContext'
import { DataVaultSettings } from './DataVaultSettings'
import { PinSettings } from './PinSettings'
import { StorageStatus } from './StorageStatus'
import { YourDataSection } from './YourDataSection'
import { createFeedbackUrl } from './feedback'

export function SettingsPage() {
  const { t } = useTranslation()
  const { language, largerText, error, setLanguage, setLargerText } =
    useAppPreferences()
  const [saving, setSaving] = useState(false)

  async function update(action: () => Promise<void>) {
    setSaving(true)
    try {
      await action()
    } catch {
      // The preferences provider displays the save error.
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-5">
      <div>
        <BackLink to="/" />
        <h1 className="text-2xl font-bold">{t('settings.title')}</h1>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {t('settings.saveError')}
        </p>
      )}
      <section className="space-y-3 rounded-2xl bg-surface p-4">
        <h2 className="text-lg font-bold">{t('settings.language')}</h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            aria-pressed={language === 'en'}
            disabled={saving}
            onClick={() => void update(() => setLanguage('en'))}
            className={`min-h-12 rounded-xl border-2 font-semibold ${
              language === 'en'
                ? 'border-brand-500 bg-brand-100 text-brand-500'
                : 'border-line-strong'
            }`}
          >
            {t('language.english')}
          </button>
          <button
            type="button"
            aria-pressed={language === 'sw'}
            disabled={saving}
            onClick={() => void update(() => setLanguage('sw'))}
            className={`min-h-12 rounded-xl border-2 font-semibold ${
              language === 'sw'
                ? 'border-brand-500 bg-brand-100 text-brand-500'
                : 'border-line-strong'
            }`}
          >
            {t('language.swahili')}
          </button>
        </div>
      </section>
      <label className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface p-4">
        <input
          type="checkbox"
          checked={largerText}
          disabled={saving}
          onChange={(event) =>
            void update(() => setLargerText(event.target.checked))
          }
          className="size-6 accent-brand-500"
        />
        <span>
          <span className="block font-semibold">{t('settings.largeText')}</span>
          <span className="block text-sm text-muted">
            {t('settings.largeTextHelp')}
          </span>
        </span>
      </label>
      <PinSettings />
      <DataVaultSettings />
      <StorageStatus />
      <YourDataSection />
      <a
        href={createFeedbackUrl(
          import.meta.env.VITE_FEEDBACK_WHATSAPP_NUMBER,
          t('settings.feedbackMessage'),
        )}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-500 px-4 text-center font-semibold text-white"
      >
        {t('settings.sendFeedback')}
      </a>
    </section>
  )
}
