import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { BackLink } from './BackLink'
import { ArrowLeftIcon } from './icons'

export function MorePage() {
  const { t } = useTranslation()

  const sections = [
    {
      to: '/more/settings',
      title: t('more.settings'),
      description: t('more.settingsHelp'),
    },
    {
      to: '/more/data',
      title: t('more.data'),
      description: t('more.dataHelp'),
    },
    {
      to: '/more/help',
      title: t('more.help'),
      description: t('more.helpHelp'),
    },
  ]

  return (
    <section className="space-y-5">
      <div>
        <BackLink to="/" />
        <h1 className="text-2xl font-bold">{t('more.title')}</h1>
      </div>
      <nav aria-label={t('more.title')} className="grid gap-3">
        {sections.map((section) => (
          <Link
            key={section.to}
            to={section.to}
            className="flex min-h-20 items-center justify-between gap-4 rounded-2xl bg-surface p-4 ring-1 ring-line transition-colors hover:bg-brand-50"
          >
            <span className="min-w-0">
              <span className="block font-semibold text-ink">
                {section.title}
              </span>
              <span className="mt-1 block text-sm text-muted">
                {section.description}
              </span>
            </span>
            <ArrowLeftIcon
              aria-hidden="true"
              className="size-5 shrink-0 rotate-180 text-brand-500"
            />
          </Link>
        ))}
      </nav>
    </section>
  )
}
