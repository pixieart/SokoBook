import type { Batch, BatchItem, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'

interface TodaysSalesProps {
  sales: Sale[]
  batches: Batch[]
  items: BatchItem[]
  onEdit: (sale: Sale) => void
  onDelete: (sale: Sale) => void
}

const timeFormatter = new Intl.DateTimeFormat('en-KE', {
  hour: 'numeric',
  minute: '2-digit',
})

export function TodaysSales({
  sales,
  batches,
  items,
  onEdit,
  onDelete,
}: TodaysSalesProps) {
  const batchNames = new Map(batches.map((batch) => [batch.id, batch.name]))
  const itemNames = new Map(items.map((item) => [item.id, item.name]))
  const total = sales.reduce((sum, sale) => sum + sale.total, 0)

  return (
    <section className="mt-8 space-y-4" aria-labelledby="todays-sales-heading">
      <div className="flex items-end justify-between gap-3">
        <h2 id="todays-sales-heading" className="text-xl font-bold">
          Today’s sales
        </h2>
        <p className="text-right text-lg font-bold text-[#087f4b]">
          {formatKes(total)}
        </p>
      </div>

      {sales.length === 0 ? (
        <p className="rounded-2xl bg-white p-4 text-sm text-[#5d6e62]">
          No sales yet today. Your sales will show here.
        </p>
      ) : (
        <ul className="space-y-3">
          {sales.map((sale) => (
            <li key={sale.id} className="rounded-2xl bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {itemNames.get(sale.itemId) ?? 'Stock item'}
                    <span className="font-normal text-[#5d6e62]">
                      {' · '}
                      {batchNames.get(sale.batchId) ?? 'Batch'}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-[#5d6e62]">
                    {sale.quantity} × {formatKes(sale.unitPrice)} ·{' '}
                    {sale.paymentMethod === 'mpesa'
                      ? 'M-Pesa'
                      : sale.paymentMethod === 'credit'
                        ? `Credit${sale.customerName ? ` · ${sale.customerName}` : ''}`
                        : 'Cash'}
                    {' · '}
                    {timeFormatter.format(sale.date)}
                  </p>
                </div>
                <p className="shrink-0 font-bold">{formatKes(sale.total)}</p>
              </div>
              <div className="mt-3 flex gap-2 border-t border-[#edf1ed] pt-2">
                <button
                  type="button"
                  onClick={() => onEdit(sale)}
                  className="min-h-12 rounded-lg px-4 font-semibold text-[#087f4b]"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(sale)}
                  className="min-h-12 rounded-lg px-4 font-semibold text-[#8a3d00]"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
