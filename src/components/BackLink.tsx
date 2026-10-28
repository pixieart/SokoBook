import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowLeftIcon } from './icons'

/*
 * Way back out of a page that is not a bottom-nav tab (record a sale, a batch,
 * deliveries, monthly report...). Bottom-nav tabs light up their section in the
 * nav itself, so they do not need one.
 *
 * `label` names the screen the trader came from ("Back to stock"); with no
 * label it returns to Home. Phone: a compact chip in the page header. Tablet
 * and up: a quiet text link above the title, where the shorter key is safer
 * for long sections such as "Back to monthly evaluation".
 */
export function BackLink({ to, label }: { to: string; label?: string }) {
  const { t } = useTranslation()

  return (
    <Link
      to={to}
      className="mb-3 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand-50 px-3 text-sm font-semibold text-brand-600 ring-1 ring-line transition-colors hover:bg-brand-100 md:min-h-12 md:gap-2 md:rounded-none md:bg-transparent md:px-0 md:ring-0 md:hover:bg-transparent"
    >
      <ArrowLeftIcon className="size-4 md:size-5" />
      {label ?? t('app.backHome')}
    </Link>
  )
}
