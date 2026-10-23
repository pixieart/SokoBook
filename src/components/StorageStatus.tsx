import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  estimateStorage,
  isStoragePersisted,
  requestPersistentStorage,
  type StorageEstimate,
} from '../db/deviceStorage'

/**
 * Shows whether the browser has promised to keep this device's data, and how
 * much room is left. Traders should be able to see that their records are
 * protected, and back up themselves if the browser refuses.
 */
export function StorageStatus() {
  const { t } = useTranslation()
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null)
  const [isAsking, setIsAsking] = useState(false)

  useEffect(() => {
    let cancelled = false
    void estimateStorage().then((next) => {
      if (!cancelled) setEstimate(next)
    })
    return () => {
      cancelled = true
    }
  }, [])

  async function askAgain() {
    setIsAsking(true)
    try {
      await requestPersistentStorage()
      setEstimate(await estimateStorage())
      if (!(await isStoragePersisted())) {
        // Some browsers only re-prompt after user interaction with the site.
        setEstimate((current) =>
          current ? { ...current, persisted: false } : current,
        )
      }
    } finally {
      setIsAsking(false)
    }
  }

  if (!estimate) {
    return null
  }

  const usedMb = estimate.usedBytes / (1024 * 1024)
  const used = usedMb >= 1 ? `${usedMb.toFixed(1)} MB` : '< 1 MB'

  return (
    <section className="space-y-3 rounded-2xl bg-surface p-4">
      <h2 className="text-lg font-bold">{t('settings.storageTitle')}</h2>
      <p className="text-sm text-muted">
        {t('settings.storageUsed', { used })}
      </p>
      {estimate.persisted ? (
        <p className="rounded-xl bg-brand-100 p-3 text-sm text-success-text">
          {t('settings.storageProtected')}
        </p>
      ) : (
        <>
          <p className="rounded-xl bg-warning-surface p-3 text-sm text-warning-text">
            {t('settings.storageNotProtected')}
          </p>
          <button
            type="button"
            disabled={isAsking}
            onClick={() => void askAgain()}
            className="min-h-12 w-full rounded-xl border border-brand-500 bg-surface px-4 font-semibold text-brand-500 disabled:opacity-50"
          >
            {isAsking ? t('settings.storageAsking') : t('settings.storageAsk')}
          </button>
        </>
      )}
    </section>
  )
}
