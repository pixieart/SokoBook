import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { repositories } from '../../db'
import type { Batch, BatchItem, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'
import { calculateBatchProfitSoFar } from './stockMetrics'

interface BatchDetailData {
  batch?: Batch
  items: BatchItem[]
  sales: Sale[]
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function BatchDetailPage() {
  const { batchId: batchIdParam } = useParams()
  const batchId = Number(batchIdParam)
  const [data, setData] = useState<BatchDetailData>({ items: [], sales: [] })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!Number.isSafeInteger(batchId) || batchId <= 0) return

    const subscription = liveQuery(async () => {
      const [batches, items, sales] = await Promise.all([
        repositories.listBatches({ includeDeleted: true }),
        repositories.listBatchItems(batchId),
        repositories.listSales(),
      ])
      return {
        batch: batches.find((candidate) => candidate.id === batchId),
        items,
        sales: sales.filter((sale) => sale.batchId === batchId),
      }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        setError(null)
      },
      error: (cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : 'Could not load this batch.',
        )
      },
    })
    return () => subscription.unsubscribe()
  }, [batchId])

  if (!Number.isSafeInteger(batchId) || batchId <= 0) {
    return <p role="alert">This batch could not be found.</p>
  }
  if (error) return <p role="alert">{error}</p>
  if (!data.batch) return <p role="status">Loading batch…</p>
  if (data.batch.isDeleted)
    return <p role="alert">This batch has been deleted.</p>

  const sales = data.sales
  const revenue = sales.reduce((total, sale) => total + sale.total, 0)
  const costOfUnitsSold = sales.reduce((total, sale) => {
    const item = data.items.find((candidate) => candidate.id === sale.itemId)
    return total + (item ? item.buyingPrice * sale.quantity : 0)
  }, 0)
  const profitSoFar = calculateBatchProfitSoFar(data.items, sales)
  const itemsById = new Map(data.items.map((item) => [item.id, item.name]))

  return (
    <section className="space-y-5">
      <div>
        <Link
          to="/stock"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-[#087f4b]"
        >
          ‹ Back to Stock
        </Link>
        <h1 className="text-2xl font-bold">{data.batch.name}</h1>
        <p className="mt-1 text-sm text-[#5d6e62]">
          Bought {formatDate(data.batch.buyDate)}
        </p>
      </div>

      <section
        className="grid grid-cols-2 gap-3"
        aria-label="Batch profit so far"
      >
        <div className="rounded-2xl bg-white p-4">
          <p className="text-sm text-[#5d6e62]">Sales revenue</p>
          <p className="mt-1 font-bold">{formatKes(revenue)}</p>
        </div>
        <div className="rounded-2xl bg-white p-4">
          <p className="text-sm text-[#5d6e62]">Cost of sold units</p>
          <p className="mt-1 font-bold">{formatKes(costOfUnitsSold)}</p>
        </div>
        <div className="col-span-2 rounded-2xl bg-[#e5f2eb] p-4">
          <p className="text-sm text-[#5d6e62]">Profit so far</p>
          <p className="mt-1 text-xl font-bold">{formatKes(profitSoFar)}</p>
          <p className="mt-1 text-sm text-[#5d6e62]">
            Sales revenue minus the buying cost of units sold.
          </p>
        </div>
      </section>

      <Link
        to={`/stock/${batchId}/packing-list`}
        className="flex min-h-12 items-center justify-center rounded-xl border border-[#087f4b] bg-white px-4 font-semibold text-[#087f4b]"
      >
        View and edit packing list
      </Link>

      <section className="space-y-3" aria-labelledby="batch-sales-heading">
        <h2 id="batch-sales-heading" className="text-xl font-bold">
          Sales from this batch
        </h2>
        {sales.length === 0 ? (
          <p className="rounded-xl bg-white p-4 text-sm text-[#5d6e62]">
            No sales from this batch yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {sales.map((sale) => (
              <li
                key={sale.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-white p-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {itemsById.get(sale.itemId) ?? data.batch?.name}
                  </p>
                  <p className="text-sm text-[#5d6e62]">
                    {formatDate(sale.date)} · {sale.quantity} sold
                  </p>
                </div>
                <p className="shrink-0 font-semibold">
                  {formatKes(sale.total)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
