import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { repositories } from '../../db'
import type { BatchItem, Expense, OwnerWithdrawal, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'
import {
  calculateMonthlyEvaluation,
  createMonthlyEvaluationPdf,
  getMonthRange,
  type MonthlyEvaluationPdfLabels,
} from './monthlyEvaluation'

interface EvaluationData {
  sales: Sale[]
  items: BatchItem[]
  expenses: Expense[]
  withdrawals: OwnerWithdrawal[]
}

function currentMonthValue(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function monthLabel(value: string, language: string): string {
  const [year, month] = value.split('-').map(Number)
  return new Intl.DateTimeFormat(language === 'sw' ? 'sw-KE' : 'en-KE', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1))
}

export function MonthlyEvaluationPage() {
  const { t, i18n } = useTranslation()
  const [month, setMonth] = useState(currentMonthValue)
  const [data, setData] = useState<EvaluationData>({
    sales: [],
    items: [],
    expenses: [],
    withdrawals: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [shareMessage, setShareMessage] = useState<string | null>(null)

  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [sales, items, expenses, withdrawals] = await Promise.all([
        repositories.listSales(),
        repositories.listBatchItems(undefined, { includeDeleted: true }),
        repositories.listExpenses(),
        repositories.listOwnerWithdrawals(),
      ])
      return { sales, items, expenses, withdrawals }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        setIsLoading(false)
        setError(null)
      },
      error: () => {
        setError(t('monthly.loadError'))
        setIsLoading(false)
      },
    })
    return () => subscription.unsubscribe()
  }, [t])

  const [year, monthNumber] = month.split('-').map(Number)
  const report = useMemo(
    () =>
      calculateMonthlyEvaluation({
        range: getMonthRange(year, monthNumber - 1),
        ...data,
      }),
    [data, monthNumber, year],
  )
  const title = `${t('monthly.title')} · ${monthLabel(month, i18n.language)}`
  const pdfLabels: MonthlyEvaluationPdfLabels = {
    brand: t('monthly.pdf.brand'),
    sales: t('monthly.sales'),
    cost: t('monthly.cost'),
    profit: t('monthly.profit'),
    margin: t('monthly.overallMargin'),
    notAvailable: t('monthly.noMargin'),
    expenses: t('monthly.expenses'),
    withdrawals: t('monthly.withdrawals'),
    unpaidCredit: t('monthly.credit'),
    discounts: t('monthly.discounts'),
    byCategory: t('monthly.pdf.byCategory'),
    categoryLine: t('monthly.pdf.categoryLine'),
    bestItems: t('monthly.pdf.bestItems'),
    slowestItems: t('monthly.pdf.slowestItems'),
    itemLine: t('monthly.pdf.itemLine'),
    itemsToRestock: t('monthly.restock'),
    restockLine: t('monthly.pdf.restockLine'),
    none: t('monthly.pdf.none'),
  }

  function downloadReport(): File {
    const file = new File(
      [createMonthlyEvaluationPdf(report, title, pdfLabels)],
      'soko-book-monthly-evaluation.pdf',
      {
        type: 'application/pdf',
      },
    )
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.style.display = 'none'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setShareMessage(t('monthly.downloaded'))
    return file
  }

  async function shareReport() {
    const file = new File(
      [createMonthlyEvaluationPdf(report, title, pdfLabels)],
      'soko-book-monthly-evaluation.pdf',
      {
        type: 'application/pdf',
      },
    )
    const shareText = t('monthly.shareText', {
      title,
      sales: formatKes(report.sales),
      profit: formatKes(report.profit),
    })
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text: shareText })
        setShareMessage(t('monthly.ready'))
        return
      }

      downloadReport()
      window.open(
        `https://wa.me/?text=${encodeURIComponent(`${shareText} ${t('monthly.attachPdf')}`)}`,
        '_blank',
        'noopener,noreferrer',
      )
      setShareMessage(t('monthly.shareFallback'))
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return
      setError(
        cause instanceof Error
          ? t('monthly.shareError', { message: cause.message })
          : t('monthly.shareErrorUnknown'),
      )
    }
  }

  if (isLoading) return <p role="status">{t('monthly.loading')}</p>
  if (error && data.sales.length === 0 && data.expenses.length === 0) {
    return (
      <p
        role="alert"
        className="rounded-xl bg-danger-surface p-4 text-danger-text"
      >
        {error}
      </p>
    )
  }

  return (
    <section className="space-y-5">
      <div>
        <Link
          to="/money"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-brand-500"
        >
          {t('monthly.back')}
        </Link>
        <h1 className="text-2xl font-bold">{t('monthly.title')}</h1>
        <label className="mt-3 block text-sm font-semibold text-muted">
          {t('monthly.choose')}
          <input
            type="month"
            value={month}
            onChange={(event) =>
              setMonth(event.target.value || currentMonthValue())
            }
            className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface px-3 text-base font-normal text-ink"
          />
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={downloadReport}
          className="min-h-14 rounded-xl bg-brand-500 px-3 font-bold text-white"
        >
          {t('monthly.download')}
        </button>
        <button
          type="button"
          onClick={() => void shareReport()}
          className="min-h-14 rounded-xl border-2 border-brand-500 bg-surface px-3 font-bold text-brand-500"
        >
          {t('monthly.share')}
        </button>
      </div>
      {shareMessage && (
        <p role="status" className="rounded-xl bg-brand-100 p-3 text-sm">
          {shareMessage}
        </p>
      )}

      <section className="space-y-3 rounded-2xl bg-surface p-4">
        <h2 className="text-xl font-bold">
          {monthLabel(month, i18n.language)}
        </h2>
        <EvaluationLine label={t('monthly.sales')} value={report.sales} />
        <EvaluationLine label={t('monthly.cost')} value={report.costOfGoods} />
        <EvaluationLine
          label={t('monthly.profit')}
          value={report.profit}
          strong
        />
        <p className="text-xs text-muted">{t('monthly.profitHelp')}</p>
        <p className="text-xs text-muted">{t('monthly.marginHelp')}</p>
        <EvaluationLine
          label={t('monthly.overallMargin')}
          value={
            report.marginPercent === null
              ? null
              : `${report.marginPercent.toFixed(1)}%`
          }
        />
        <EvaluationLine label={t('monthly.expenses')} value={report.expenses} />
        <EvaluationLine
          label={t('monthly.withdrawals')}
          value={report.withdrawals}
        />
        <EvaluationLine
          label={t('monthly.credit')}
          value={report.unpaidCredit}
        />
        <EvaluationLine
          label={t('monthly.discounts')}
          value={report.discountsGiven}
        />
      </section>

      <section className="space-y-3 rounded-2xl bg-surface p-4">
        <h2 className="text-xl font-bold">{t('monthly.categories')}</h2>
        {report.categories.length === 0 ? (
          <p className="text-sm text-muted">{t('monthly.noSales')}</p>
        ) : (
          report.categories.map((category) => (
            <div
              key={category.category}
              className="border-b border-line-soft pb-3 last:border-0 last:pb-0"
            >
              <p className="font-semibold">{category.category}</p>
              <p className="text-sm text-muted">
                {formatKes(category.sales)} sales · {formatKes(category.profit)}{' '}
                {t('monthly.grossProfit')} ·{' '}
                {category.marginPercent === null
                  ? t('monthly.noMargin')
                  : `${category.marginPercent.toFixed(1)}% ${t('stock.margin')}`}
              </p>
            </div>
          ))
        )}
      </section>

      <MovementSection title={t('monthly.best')} entries={report.bestItems} />
      <MovementSection
        title={t('monthly.slowest')}
        entries={report.slowestItems}
      />

      <section className="space-y-3 rounded-2xl bg-surface p-4">
        <h2 className="text-xl font-bold">{t('monthly.restock')}</h2>
        {report.itemsToRestock.length === 0 ? (
          <p className="text-sm text-muted">{t('monthly.noneToRestock')}</p>
        ) : (
          report.itemsToRestock.map((item) => (
            <p key={item.id} className="text-sm">
              <span className="font-semibold">{item.code ?? item.name}</span> ·{' '}
              {item.quantityRemaining} left (level {item.restockLevel})
            </p>
          ))
        )}
        <Link
          to="/stock/restock"
          className="inline-flex min-h-12 items-center font-semibold text-brand-500"
        >
          {t('monthly.openRestock')}
        </Link>
      </section>
    </section>
  )
}

function EvaluationLine({
  label,
  value,
  strong = false,
}: {
  label: string
  value: number | string | null
  strong?: boolean
}) {
  return (
    <div
      className={`flex items-start justify-between gap-3 ${strong ? 'border-t border-line-soft pt-3 text-lg font-bold' : 'text-sm'}`}
    >
      <span>{label}</span>
      <span className="text-right">
        {typeof value === 'number' ? formatKes(value) : (value ?? '—')}
      </span>
    </div>
  )
}

function MovementSection({
  title,
  entries,
}: {
  title: string
  entries: { item: BatchItem; quantitySold: number; sales: number }[]
}) {
  const { t } = useTranslation()
  return (
    <section className="space-y-3 rounded-2xl bg-surface p-4">
      <h2 className="text-xl font-bold">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-muted">{t('monthly.noItems')}</p>
      ) : (
        <ol className="space-y-2">
          {entries.map((entry, index) => (
            <li
              key={entry.item.id}
              className="flex justify-between gap-3 text-sm"
            >
              <span>
                {index + 1}. {entry.item.code ?? entry.item.name}
              </span>
              <span className="text-right">
                {t('monthly.sold', {
                  count: entry.quantitySold,
                  amount: formatKes(entry.sales),
                })}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
