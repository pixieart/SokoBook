import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppPreferences } from './appPreferencesContext'

export function PinSettings() {
  const { t } = useTranslation()
  const { hasPin, setPin } = useAppPreferences()
  const [pin, setPinDraft] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    if (pin !== confirmation) {
      setError(t('settings.pinMismatch'))
      return
    }
    setIsSaving(true)
    try {
      await setPin(pin)
      setNotice(t('settings.pinSetSuccess'))
      setPinDraft('')
      setConfirmation('')
    } catch {
      setError(t('settings.pinSaveError'))
    } finally {
      setIsSaving(false)
    }
  }

  async function removePin() {
    if (!window.confirm(t('settings.removePinConfirm'))) return
    setIsSaving(true)
    setError(null)
    setNotice(null)
    try {
      await setPin(undefined)
      setNotice(t('settings.pinRemoved'))
    } catch {
      setError(t('settings.pinSaveError'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4">
      <h2 className="text-lg font-bold">{t('settings.pinTitle')}</h2>
      <p className="text-sm text-[#5d6e62]">{t('settings.pinHelp')}</p>
      <p className="text-sm text-[#5d6e62]">{t('settings.pinSavedHash')}</p>
      <form onSubmit={(event) => void submit(event)} className="space-y-3">
        <label className="block text-sm font-medium">
          {t('settings.pinLabel')}
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            pattern="[0-9]{4,6}"
            minLength={4}
            maxLength={6}
            value={pin}
            onChange={(event) =>
              setPinDraft(event.target.value.replace(/\D/g, '').slice(0, 6))
            }
            required
            className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-lg tracking-[0.4em]"
          />
        </label>
        <label className="block text-sm font-medium">
          {t('settings.pinConfirmLabel')}
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            pattern="[0-9]{4,6}"
            minLength={4}
            maxLength={6}
            value={confirmation}
            onChange={(event) =>
              setConfirmation(event.target.value.replace(/\D/g, '').slice(0, 6))
            }
            required
            className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-lg tracking-[0.4em]"
          />
        </label>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#fff0e6] p-3 text-sm text-[#8a3d00]"
          >
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="rounded-xl bg-[#e5f2eb] p-3 text-sm text-[#087f4b]"
          >
            {notice}
          </p>
        )}
        <button
          type="submit"
          disabled={isSaving || pin.length < 4 || confirmation.length < 4}
          className="min-h-12 w-full rounded-xl bg-[#087f4b] px-4 font-semibold text-white disabled:opacity-50"
        >
          {isSaving ? t('settings.savingPin') : t('settings.pinSet')}
        </button>
      </form>
      {hasPin && (
        <button
          type="button"
          disabled={isSaving}
          onClick={() => void removePin()}
          className="min-h-12 w-full rounded-xl border border-[#8a3d00] px-4 font-semibold text-[#8a3d00] disabled:opacity-50"
        >
          {t('settings.pinRemove')}
        </button>
      )}
    </section>
  )
}
