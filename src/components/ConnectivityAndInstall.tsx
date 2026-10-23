import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function ConnectivityAndInstall() {
  const { t } = useTranslation()
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [wasOffline, setWasOffline] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(
    null,
  )
  const [dismissed, setDismissed] = useState(false)
  const [installError, setInstallError] = useState(false)
  const [isIos] = useState(
    () =>
      typeof navigator !== 'undefined' &&
      /iphone|ipad|ipod/i.test(navigator.userAgent),
  )
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator &&
        (navigator as Navigator & { standalone?: boolean }).standalone === true)
    )
  })

  useEffect(() => {
    const updateOnline = () => {
      const online = navigator.onLine
      setIsOnline(online)
      if (!online) {
        setWasOffline(true)
      } else {
        window.setTimeout(() => setWasOffline(false), 3500)
      }
    }
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setIsInstalled(true)
      setInstallPrompt(null)
    }

    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  async function install() {
    if (!installPrompt) return
    setInstallError(false)
    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') setIsInstalled(true)
      setInstallPrompt(null)
    } catch {
      setInstallError(true)
    }
  }

  const showInstall =
    !isInstalled && !dismissed && (Boolean(installPrompt) || isIos)

  return (
    <div className="space-y-2">
      {!isOnline && (
        <p
          role="status"
          className="rounded-xl bg-warning-surface px-4 py-3 text-sm font-semibold text-warning-text"
        >
          {t('app.offline')}
        </p>
      )}
      {isOnline && wasOffline && (
        <p
          role="status"
          className="rounded-xl bg-brand-100 px-4 py-3 text-sm font-semibold text-brand-500"
        >
          {t('app.online')}
        </p>
      )}
      {showInstall && (
        <aside
          aria-label={t('app.install')}
          className="flex items-center gap-2 rounded-xl bg-surface p-3 shadow-lg ring-1 ring-line"
        >
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold leading-snug">{t('app.install')}</p>
            <p className="mt-0.5 text-xs leading-snug text-muted">
              {isIos ? t('app.installIos') : t('app.installShort')}
            </p>
            {installError && (
              <p role="alert" className="mt-1 text-xs text-danger-text">
                {t('app.installFailed')}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {installPrompt && (
              <button
                type="button"
                onClick={() => void install()}
                className="min-h-11 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-white"
              >
                {t('app.install')}
              </button>
            )}
            {/* Always dismissible, whether or not the browser offers install. */}
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label={t('app.dismiss')}
              className="flex size-11 items-center justify-center rounded-lg text-lg text-muted"
            >
              ×
            </button>
          </div>
        </aside>
      )}
    </div>
  )
}
