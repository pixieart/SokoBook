import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PlusIcon } from './icons'
import { useSalesData } from '../features/sales/useSalesData'
import { buildHomeSummary } from '../features/home/homeSummary'
import { formatKes } from '../i18n/formatKes'

export function HomePage() {
  const { t } = useTranslation()
  const { batches, items, sales, isLoading, loadError } = useSalesData()
  const { today, stock, lowStock, week } = buildHomeSummary(
    batches,
    items,
    sales,
  )
  const hasNoData =
    stock.itemsRemaining === 0 && week.sales === 0 && sales.length === 0

  if (isLoading) {
    return (
      <p role="status" className="text-muted">
        {t('home.loading')}
      </p>
    )
  }

  return (
    <section className="space-y-5">
      <div>
        <p className="text-sm font-medium text-muted">{t('home.welcome')}</p>
        <h1 className="mt-1 text-xl font-bold leading-tight sm:text-2xl">
          {t('home.title')}
        </h1>
      </div>

      {loadError && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {t('home.loadError')}
        </p>
      )}

      {/*
        Hero: the day's takings over the market photo, so it reads as a stall
        rather than a bank app. One dominant number, per the reference design.
      */}
      <div className="market-photo overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-6">
        {today.salesCount === 0 ? (
          <>
            <p className="text-sm font-medium text-white/80">
              {t('home.salesToday')}
            </p>
            <p className="mt-2 font-display text-xl font-bold tracking-tight sm:text-3xl">
              {t('home.noSalesToday')}
            </p>
            <Link
              to="/sales"
              className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-accent-lime px-4 font-bold text-on-accent"
            >
              <PlusIcon className="size-5" />
              {t('home.recordSale')}
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-white/80">
              {t('home.salesToday')}
            </p>
            <p className="mt-1 font-display text-3xl font-bold tracking-tight sm:text-5xl">
              {formatKes(today.salesTotal)}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="text-white/80">
                {t('home.salesCount', { count: today.salesCount })}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-900/40 px-2.5 py-1 font-semibold">
                <span className="size-1.5 rounded-full bg-accent-lime" />
                {t('home.profitToday')} {formatKes(today.profit)}
              </span>
            </div>
          </>
        )}
      </div>

      {/*
        "Record a sale" deliberately lives in one place: the hero when the day
        has no sales yet, and this row once it does. Two buttons for the same
        action one above the other just make the trader choose between identical
        next steps. With no data at all, the Get started card carries the next
        steps instead.
      */}
      {hasNoData || today.salesCount === 0 ? null : (
        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/sales"
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-accent-lime px-4 py-3 text-center font-bold text-on-accent transition-colors hover:bg-accent-lime-700"
          >
            <PlusIcon className="size-5 shrink-0" />
            {t('home.recordSale')}
          </Link>
          <Link
            to="/stock"
            className="flex min-h-14 items-center justify-center rounded-2xl bg-surface px-4 py-3 text-center font-semibold text-brand-500 ring-1 ring-line transition-colors hover:bg-brand-50"
          >
            {t('home.viewStock')}
          </Link>
        </div>
      )}

      {/*
        A trader with no stock faces four cards of zero, which takes a whole
        screen to say nothing. Show one clear next step instead, and reveal the
        tiles once there is something to report.
      */}
      {hasNoData ? (
        <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
          <p className="font-semibold">{t('home.getStarted')}</p>
          <p className="mt-1 text-sm text-muted">{t('home.getStartedHelp')}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link
              to="/stock"
              className="flex min-h-12 items-center justify-center rounded-xl bg-brand-500 px-4 font-semibold text-white"
            >
              {t('home.addStock')}
            </Link>
            <Link
              to="/receiving"
              className="flex min-h-12 items-center justify-center rounded-xl px-4 font-semibold text-brand-500 ring-1 ring-brand-500"
            >
              {t('stock.receive')}
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label={t('home.stockOnHand')}
            value={String(stock.itemsRemaining)}
            detail={`${formatKes(stock.costValue)} ${t('home.stockValue')}`}
          />
          <StatTile
            label={t('home.thisWeek')}
            value={formatKes(week.sales)}
            detail={`${t('home.weekProfit')} ${formatKes(week.profit)}`}
            to="/money"
            action={t('home.viewMoney')}
          />
          <StatTile
            label={t('home.lowStock')}
            value={String(lowStock.length)}
            detail={
              lowStock.length ? t('home.lowStockHelp') : t('home.allGood')
            }
            tone={lowStock.length ? 'warning' : 'normal'}
          />
          <StatTile
            label={t('home.slowStockTitle')}
            value={String(stock.slowBatchCount)}
            detail={
              stock.slowBatchCount === 0
                ? t('home.noSlowStock')
                : t('home.slowBatches', { count: stock.slowBatchCount })
            }
            tone={stock.slowBatchCount ? 'warning' : 'normal'}
          />
        </div>
      )}
    </section>
  )
}

function StatTile({
  label,
  value,
  detail,
  tone = 'normal',
  to,
  action,
}: {
  label: string
  value: string
  detail: string
  tone?: 'normal' | 'warning'
  to?: string
  action?: string
}) {
  return (
    <div
      className={`rounded-2xl bg-surface p-4 ring-1 ${
        tone === 'warning' ? 'ring-warning' : 'ring-line'
      }`}
    >
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tracking-tight">
        {value}
      </p>
      <p className="mt-1 text-sm leading-snug text-muted">{detail}</p>
      {to && action && (
        <Link
          to={to}
          className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-500"
        >
          {action}
        </Link>
      )}
    </div>
  )
}
