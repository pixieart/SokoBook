import { useTranslation } from 'react-i18next'
import type { Batch, BatchItem, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'

interface TodaysSalesProps {
  sales: Sale[]
  batches: Batch[]
  items: BatchItem[]
  onEdit: (sale: Sale) => void
  onDelete: (sale: Sale) => void
}

export function TodaysSales({
  sales,
  batches,
  items,
  onEdit,
  onDelete,
}: TodaysSalesProps) {
  const { t, i18n } = useTranslation()
  const timeFormatter = new Intl.DateTimeFormat(
    i18n.language === 'sw' ? 'sw-KE' : 'en-KE',
    {
      hour: 'numeric',
      minute: '2-digit',
    },
  )
  const batchNames = new Map(batches.map((batch) => [batch.id, batch.name]))
  const itemNames = new Map(
    items.map((item) => [
      item.id,
      item.code
        ? item.name && item.name !== item.code
          ? `${item.code} · ${item.name}`
          : item.code
        : item.name,
    ]),
  )
  const total = sales.reduce((sum, sale) => sum + sale.total, 0)

  return (
    <section className="mt-8 space-y-4" aria-labelledby="todays-sales-heading">
      <div className="flex items-end justify-between gap-3">
        <h2 id="todays-sales-heading" className="text-xl font-bold">
          {t('sale.today')}
        </h2>
        <p className="text-right text-lg font-bold text-brand-500">
          {formatKes(total)}
        </p>
      </div>

      {sales.length === 0 ? (
        <p className="rounded-2xl bg-surface p-4 text-sm text-muted">
          {t('sale.noneToday')}
        </p>
      ) : (
        <ul className="space-y-3">
          {sales.map((sale) => (
            <li key={sale.id} className="rounded-2xl bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {itemNames.get(sale.itemId) ?? t('sale.stockItem')}
                    <span className="font-normal text-muted">
                      {' · '}
                      {batchNames.get(sale.batchId) ?? t('sale.batch')}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {sale.quantity} × {formatKes(sale.unitPrice)} ·{' '}
                    {sale.paymentMethod === 'mpesa'
                      ? t('sale.payment.mpesa')
                      : sale.paymentMethod === 'credit'
                        ? `${t('sale.payment.credit')}${sale.customerName ? ` · ${sale.customerName}` : ''}`
                        : t('sale.payment.cash')}
                    {' · '}
                    {timeFormatter.format(sale.date)}
                  </p>
                </div>
                <p className="shrink-0 font-bold">{formatKes(sale.total)}</p>
              </div>
              <div className="mt-3 flex gap-2 border-t border-line-soft pt-2">
                <button
                  type="button"
                  onClick={() => onEdit(sale)}
                  className="min-h-12 rounded-lg px-4 font-semibold text-brand-500"
                >
                  {t('sale.editButton')}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(sale)}
                  className="min-h-12 rounded-lg px-4 font-semibold text-danger-text"
                >
                  {t('sale.deleteButton')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
