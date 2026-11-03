import { useTranslation } from 'react-i18next'
import { BackLink } from './BackLink'
import { createFeedbackUrl } from './feedback'

export function HelpPage({ onStartTutorial }: { onStartTutorial: () => void }) {
  const { t } = useTranslation()

  return (
    <section className="space-y-5">
      <div>
        <BackLink to="/more" label={t('app.nav.more')} />
        <h1 className="text-2xl font-bold">{t('more.help')}</h1>
      </div>
      <section className="space-y-4 rounded-2xl bg-surface p-4">
        <p className="text-muted">{t('more.helpHelp')}</p>
        <button
          type="button"
          onClick={onStartTutorial}
          className="flex min-h-12 w-full items-center justify-center rounded-xl border border-brand-500 px-4 text-center font-semibold text-brand-500"
        >
          {t('more.tutorialReplay')}
        </button>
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
    </section>
  )
}
