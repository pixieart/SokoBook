import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { BackLink } from '../../components/BackLink'
import { repositories } from '../../db'
import type { Batch, BatchItem, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'
import { BatchForm, type NewBatchDetails } from './BatchForm'
import {
  getBatchStockSummary,
  isSlowStock,
  SLOW_STOCK_DAYS,
} from './stockMetrics'

interface StockData {
  batches: Batch[]
  items: BatchItem[]
  sales: Sale[]
}

type StockFilter = 'inStock' | 'soldOut'

function unitLabel(
  unit: Batch['unit'],
  quantity: number,
  t: (key: string) => string,
): string {
  const plural = quantity !== 1
  switch (unit) {
    case 'bale':
      return t(plural ? 'batch.bales' : 'batch.bale')
    case 'bundle':
      return t(plural ? 'batch.bundles' : 'batch.bundle')
    default:
      return t(plural ? 'batch.pieces' : 'batch.piece')
  }
}

export function StockPage() {
  const { t } = useTranslation()
  const [data, setData] = useState<StockData>({
    batches: [],
    items: [],
    sales: [],
  })
  const [error, setError] = useState<string | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [filter, setFilter] = useState<StockFilter>('inStock')

  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [batches, items, sales] = await Promise.all([
        repositories.listBatches(),
        repositories.listBatchItems(),
        repositories.listSales(),
      ])
      return { batches, items, sales }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        setError(null)
      },
      error: () => {
        setError(t('stock.loadError'))
      },
    })
    return () => subscription.unsubscribe()
  }, [t])

  const stockBatches = useMemo(
    () =>
      data.batches.map((batch) => {
        const items = data.items.filter((item) => item.batchId === batch.id)
        return {
          batch,
          items,
          summary: getBatchStockSummary(items),
          isSlow: isSlowStock(
            batch,
            data.sales.filter((sale) => sale.batchId === batch.id),
          ),
        }
      }),
    [data],
  )
  const inStockCount = stockBatches.filter(
    ({ summary }) => summary.remainingQuantity > 0,
  ).length
  const soldOutCount = stockBatches.length - inStockCount
  const visibleBatches = stockBatches.filter(({ summary }) =>
    filter === 'inStock'
      ? summary.remainingQuantity > 0
      : summary.remainingQuantity === 0,
  )

  async function createBatch(details: NewBatchDetails) {
    setIsCreating(true)
    setError(null)
    try {
      await repositories.createBatch({
        name: details.name,
        unit: details.unit,
        buyDate: details.buyDate,
        costTotal: details.quantity * details.buyingPrice,
        notes: '',
        items: [
          {
            name: details.name,
            category: 'other',
            quantity: details.quantity,
            buyingPrice: details.buyingPrice,
            sellingPrice: details.sellingPrice,
          },
        ],
      })
      setIsFormOpen(false)
    } catch {
      setError(t('batch.saveError'))
    } finally {
      setIsCreating(false)
    }
  }

  async function createSampleBatch() {
    setIsCreating(true)
    setError(null)
    try {
      await repositories.createBatch({
        name: t('stock.sampleBatch'),
        supplier: t('stock.sampleSupplier'),
        buyDate: new Date(),
        notes: '',
        items: [
          {
            name: 'Men jeans',
            category: 'Jeans',
            quantity: 12,
            buyingPrice: 900,
            sellingPrice: 1500,
            marketPrice: 1800,
          },
          {
            name: 'Women jeans',
            category: 'Jeans',
            quantity: 8,
            buyingPrice: 1100,
            sellingPrice: 1800,
            marketPrice: 2000,
          },
        ],
      })
    } catch {
      setError(t('stock.sampleError'))
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <section className="space-y-5">
      {/*
        Phone: the title keeps the full width and "Add batch" is a full-width
        button under it. Side by side, the button squeezed the description into
        a narrow column. Tablet and up there is room to sit them in a row.
      */}
      <div>
        <BackLink to="/" />
        <div className="sm:flex sm:items-start sm:justify-between sm:gap-3">
          <div>
            <h1 className="text-2xl font-bold">{t('stock.title')}</h1>
            <p className="mt-1 text-muted">{t('stock.description')}</p>
          </div>
          {!isFormOpen && (
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              className="mt-3 min-h-12 w-full shrink-0 rounded-xl bg-brand-500 px-4 font-bold text-white sm:mt-0 sm:w-auto"
            >
              {t('stock.addBatch')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {error}
        </p>
      )}

      <nav className="grid gap-2 sm:grid-cols-3" aria-label={t('stock.tools')}>
        <Link
          to="/stock/general"
          className="flex min-h-14 items-center justify-center rounded-xl bg-ink px-4 text-center font-semibold text-white"
        >
          {t('stock.general')}
        </Link>
        <Link
          to="/stock/restock"
          className="flex min-h-14 items-center justify-center rounded-xl px-4 text-center font-semibold text-brand-500 ring-1 ring-brand-500"
        >
          {t('stock.restock')}
        </Link>
        <Link
          to="/receiving"
          className="flex min-h-14 items-center justify-center rounded-xl px-4 text-center font-semibold text-brand-500 ring-1 ring-brand-500"
        >
          {t('stock.receive')}
        </Link>
      </nav>

      {isFormOpen && (
        <BatchForm
          isSaving={isCreating}
          onCancel={() => setIsFormOpen(false)}
          onSave={createBatch}
        />
      )}

      {data.batches.length === 0 ? (
        <div className="rounded-2xl bg-surface p-5">
          <p className="font-semibold">{t('stock.noStock')}</p>
          <p className="mt-1 text-sm text-muted">{t('stock.noStockHelp')}</p>
          {!isFormOpen && (
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              className="mt-4 min-h-12 w-full rounded-xl bg-brand-500 px-4 font-bold text-white"
            >
              {t('stock.addFirst')}
            </button>
          )}
          {!isFormOpen && (
            <button
              type="button"
              disabled={isCreating}
              onClick={() => void createSampleBatch()}
              className="mt-2 min-h-12 w-full rounded-xl border border-brand-500 bg-surface px-4 font-semibold text-brand-500 disabled:opacity-50"
            >
              {isCreating ? t('stock.sampleAdding') : t('stock.sample')}
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            className="grid grid-cols-2 rounded-xl bg-line-track p-1"
            aria-label={t('stock.filter')}
          >
            <button
              type="button"
              aria-pressed={filter === 'inStock'}
              onClick={() => setFilter('inStock')}
              className={`min-h-12 rounded-lg px-2 text-sm font-semibold ${
                filter === 'inStock'
                  ? 'bg-surface text-brand-500 shadow-sm'
                  : 'text-muted'
              }`}
            >
              {t('stock.inStock', { count: inStockCount })}
            </button>
            <button
              type="button"
              aria-pressed={filter === 'soldOut'}
              onClick={() => setFilter('soldOut')}
              className={`min-h-12 rounded-lg px-2 text-sm font-semibold ${
                filter === 'soldOut'
                  ? 'bg-surface text-brand-500 shadow-sm'
                  : 'text-muted'
              }`}
            >
              {t('stock.soldOut', { count: soldOutCount })}
            </button>
          </div>

          {visibleBatches.length === 0 ? (
            <p className="rounded-2xl bg-surface p-5 text-sm text-muted">
              {filter === 'inStock'
                ? t('stock.noBatchesLeft')
                : t('stock.noSoldOut')}
            </p>
          ) : (
            <ul className="space-y-3">
              {visibleBatches.map(({ batch, items, summary, isSlow }) => (
                <li
                  key={batch.id}
                  className={`rounded-2xl bg-surface p-4 ${
                    isSlow ? 'ring-1 ring-warning' : ''
                  }`}
                >
                  <Link
                    to={`/stock/${batch.id}`}
                    className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-bold">{batch.name}</span>
                      {isSlow && (
                        <span className="shrink-0 rounded-full bg-warning-surface px-2 py-1 text-xs font-semibold text-warning-text">
                          {t('stock.slow')}
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm text-muted">
                      {unitLabel(batch.unit, summary.remainingQuantity, t)}
                      {' · '}
                      {t('stock.left', { count: summary.remainingQuantity })}
                    </span>
                    <span className="mt-3 block text-sm text-muted">
                      {t('stock.soldProgress', {
                        sold: summary.soldQuantity,
                        total: summary.totalQuantity,
                      })}
                    </span>
                    <span
                      role="progressbar"
                      aria-label={t('stock.batchSold', { name: batch.name })}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(summary.percentSold)}
                      {...(summary.percentSold > 0
                        ? {}
                        : { 'aria-hidden': true })}
                      className="mt-2 flex h-3 items-center"
                    >
                      {summary.percentSold > 0 ? (
                        <span className="block h-full w-full overflow-hidden rounded-full bg-line-track">
                          <span
                            className="block h-full rounded-full bg-brand-500"
                            style={{
                              width: `${Math.min(100, summary.percentSold)}%`,
                            }}
                          />
                        </span>
                      ) : (
                        <span className="h-px w-full bg-line-soft" />
                      )}
                    </span>
                    <span className="mt-2 flex min-h-12 items-center justify-between border-t border-line-soft pt-2 font-semibold text-brand-500">
                      <span>{t('stock.viewDetails')}</span>
                      <span aria-hidden="true">›</span>
                    </span>
                  </Link>
                  <Link
                    to={`/stock/${batch.id}/packing-list`}
                    className="mt-1 inline-flex min-h-12 items-center font-semibold text-brand-500"
                  >
                    {t('stock.packingItems', { count: items.length })}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {data.batches.length > 0 && (
        <>
          {!isFormOpen && (
            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              className="min-h-12 w-full rounded-xl border border-brand-500 bg-surface px-4 font-semibold text-brand-500"
            >
              {t('stock.addBatch')}
            </button>
          )}
          <p className="text-sm text-muted">
            {t('stock.slowHelp', { days: SLOW_STOCK_DAYS })}
          </p>
          {data.items.length > 0 && (
            <p className="text-sm font-semibold text-ink">
              {t('stock.itemsAtBp')}{' '}
              {formatKes(
                data.items.reduce(
                  (sum, item) =>
                    sum + item.quantityRemaining * item.buyingPrice,
                  0,
                ),
              )}
            </p>
          )}
        </>
      )}
    </section>
  )
}
