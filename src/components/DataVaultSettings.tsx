import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  checkRecoveryWords,
  createRecoveryWords,
  RECOVERY_WORD_COUNT,
  recoveryPhrase,
} from '../db/recoveryKey'
import { useAppPreferences } from './appPreferencesContext'

function downloadPhrase(phrase: string) {
  const file = new Blob([`${phrase}\n`], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = 'soko-book-recovery-phrase.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function DataVaultSettings() {
  const { t } = useTranslation()
  const { isVaultEnabled, enableVault } = useAppPreferences()
  const [words, setWords] = useState<string[] | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const phrase = words ? recoveryPhrase(words) : ''
  const checkedConfirmation = checkRecoveryWords(confirmation)
  const matches =
    words !== null &&
    checkedConfirmation.ok &&
    recoveryPhrase(checkedConfirmation.words) === phrase

  async function protectRecords() {
    if (!matches || isSaving) {
      setError(t('settings.recoveryPhraseMismatch'))
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await enableVault(phrase)
      setWords(null)
      setConfirmation('')
    } catch {
      setError(t('settings.vaultSetupError'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="space-y-3 rounded-2xl bg-surface p-4">
      <div>
        <h2 className="text-lg font-bold">{t('settings.vaultTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{t('settings.vaultHelp')}</p>
      </div>

      {isVaultEnabled ? (
        <p className="rounded-xl bg-brand-100 p-3 text-sm font-medium text-brand-500">
          {t('settings.vaultEnabled')}
        </p>
      ) : words === null ? (
        <button
          type="button"
          onClick={() => {
            setWords(createRecoveryWords())
            setError(null)
          }}
          className="min-h-12 w-full rounded-xl border border-brand-500 px-4 font-semibold text-brand-500"
        >
          {t('settings.createRecoveryKey')}
        </button>
      ) : (
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl bg-canvas p-3">
            <h3 className="font-semibold">
              {t('settings.recoveryPhraseTitle')}
            </h3>
            <p className="text-sm text-muted">
              {t('settings.recoveryPhraseHelp')}
            </p>
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {words.map((word, index) => (
                <li
                  key={`${index}-${word}`}
                  className="rounded-lg border border-line-soft bg-surface px-2 py-2 text-sm"
                >
                  <span className="mr-2 text-muted">{index + 1}.</span>
                  <span className="font-semibold">{word}</span>
                </li>
              ))}
            </ol>
            <button
              type="button"
              onClick={() => downloadPhrase(phrase)}
              className="min-h-12 w-full rounded-xl border border-brand-500 px-4 font-semibold text-brand-500"
            >
              {t('settings.downloadRecoveryKey')}
            </button>
          </div>

          <label className="block font-medium">
            {t('settings.recoveryConfirmLabel')}
            <textarea
              value={confirmation}
              onChange={(event) => {
                setConfirmation(event.target.value)
                setError(null)
              }}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              rows={4}
              className="mt-1 min-h-28 w-full rounded-xl border border-line-strong px-3 py-2 font-normal"
            />
            <span className="mt-1 block text-sm text-muted">
              {t('settings.recoveryConfirmHelp', {
                count: RECOVERY_WORD_COUNT,
              })}
            </span>
          </label>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
            >
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={isSaving || !matches}
            onClick={() => void protectRecords()}
            className="min-h-12 w-full rounded-xl bg-brand-500 px-4 font-semibold text-white disabled:opacity-50"
          >
            {isSaving
              ? t('settings.creatingVault')
              : t('settings.enableEncryption')}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              setWords(null)
              setConfirmation('')
              setError(null)
            }}
            className="min-h-12 w-full rounded-xl border border-line-strong px-4 font-semibold"
          >
            {t('settings.cancel')}
          </button>
        </div>
      )}
    </section>
  )
}
