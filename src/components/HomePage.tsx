import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { formatKes } from '../i18n/formatKes'

export function HomePage() {
  const { t } = useTranslation()
  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-[#5d6e62]">
          {t('home.welcome')}
        </p>
        <h1 className="mt-1 text-2xl font-bold">{t('home.title')}</h1>
      </div>

      <div className="rounded-2xl bg-[#087f4b] p-5 text-white">
        <p className="text-sm">{t('home.salesToday')}</p>
        <p className="mt-1 text-3xl font-bold">{formatKes(0)}</p>
        <p className="mt-2 text-sm">{t('app.slogan')}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Link
          to="/sales"
          className="flex min-h-12 items-center justify-center rounded-xl bg-white px-4 py-3 text-center font-semibold text-[#087f4b]"
        >
          {t('home.recordSale')}
        </Link>
        <Link
          to="/stock"
          className="flex min-h-12 items-center justify-center rounded-xl bg-white px-4 py-3 text-center font-semibold text-[#087f4b]"
        >
          {t('home.viewStock')}
        </Link>
      </div>
    </section>
  )
}
