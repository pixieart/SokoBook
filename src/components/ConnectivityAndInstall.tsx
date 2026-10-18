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
          className="rounded-xl bg-[#fff4d6] px-4 py-3 text-sm font-semibold text-[#704b00]"
        >
          {t('app.offline')}
        </p>
      )}
      {isOnline && wasOffline && (
        <p
          role="status"
          className="rounded-xl bg-[#e5f2eb] px-4 py-3 text-sm font-semibold text-[#087f4b]"
        >
          {t('app.online')}
        </p>
      )}
      {showInstall && (
        <aside className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 shadow-sm">
          <div className="text-sm">
            <p className="font-semibold">{t('app.install')}</p>
            <p className="text-[#5d6e62]">
              {isIos ? t('app.installIos') : t('app.installHelp')}
            </p>
            {installError && (
              <p role="alert" className="text-[#8a3d00]">
                {t('app.installFailed')}
              </p>
            )}
          </div>
          {installPrompt ? (
            <button
              type="button"
              onClick={() => void install()}
              className="min-h-12 shrink-0 rounded-xl bg-[#087f4b] px-3 font-semibold text-white"
            >
              {t('app.install')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="min-h-12 shrink-0 rounded-xl px-3 font-semibold text-[#087f4b]"
            >
              {t('app.dismiss')}
            </button>
          )}
        </aside>
      )}
    </div>
  )
}
