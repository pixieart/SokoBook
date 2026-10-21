import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { repositories } from '../../db'
import type { BatchItem, RestockOrder, Sale } from '../../db'
import { getFastAndSlowMovers, getRestockSuggestions } from './restock'

interface RestockData {
  items: BatchItem[]
  sales: Sale[]
  orders: RestockOrder[]
}

function itemLabel(item: BatchItem): string {
  return item.code
    ? item.name && item.name !== item.code
      ? `${item.code} · ${item.name}`
      : item.code
    : item.name
}

export function RestockPage() {
  const { t } = useTranslation()
  const [data, setData] = useState<RestockData>({
    items: [],
    sales: [],
    orders: [],
  })
  const [error, setError] = useState<string | null>(null)
  const [savingItemId, setSavingItemId] = useState<number | null>(null)
  const [now] = useState(() => new Date())

  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [items, sales, orders] = await Promise.all([
        repositories.listBatchItems(),
        repositories.listSales(),
        repositories.listRestockOrders(),
      ])
      return { items, sales, orders }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        setError(null)
      },
      error: () => {
        setError(t('restock.loadingError'))
      },
    })
    return () => subscription.unsubscribe()
  }, [t])

  const suggestions = useMemo(
    () => getRestockSuggestions(data.items, data.sales, data.orders, now),
    [data, now],
  )
  const movers = useMemo(
    () => getFastAndSlowMovers(data.items, data.sales, now),
    [data, now],
  )

  async function markOrdered(itemId: number, suggestedQuantity: number) {
    setSavingItemId(itemId)
    setError(null)
    try {
      await repositories.markRestockOrdered({ itemId, suggestedQuantity })
    } catch {
      setError(t('restock.saveError'))
    } finally {
      setSavingItemId(null)
    }
  }

  return (
    <section className="space-y-5">
      <div>
        <Link
          to="/stock"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-brand-500"
        >
          {t('restock.back')}
        </Link>
        <h1 className="text-2xl font-bold">{t('restock.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('restock.explainer')}</p>
      </div>

      <Link
        to="/receiving"
        className="flex min-h-14 items-center justify-center rounded-2xl bg-brand-500 px-4 text-center font-bold text-white"
      >
        {t('restock.receive')}
      </Link>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {error}
        </p>
      )}

      <section className="space-y-3" aria-labelledby="restock-list-heading">
        <h2 id="restock-list-heading" className="text-xl font-bold">
          {t('restock.list')}
        </h2>
        {suggestions.length === 0 ? (
          <p className="rounded-2xl bg-surface p-4 text-sm text-muted">
            {t('restock.none')}
          </p>
        ) : (
          <ul className="space-y-3">
            {suggestions.map((suggestion) => {
              const isOrdered = suggestion.order?.status === 'ordered'
              return (
                <li
                  key={suggestion.item.id}
                  className="space-y-2 rounded-2xl bg-surface p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold">{itemLabel(suggestion.item)}</p>
                      <p className="text-sm text-muted">
                        {suggestion.item.supplierSection ??
                          suggestion.item.category}{' '}
                        · {suggestion.item.quantityRemaining} left · level{' '}
                        {suggestion.item.restockLevel}
                      </p>
                    </div>
                    <p className="text-right text-sm font-semibold">
                      {t('restock.soldLast30', {
                        count: suggestion.soldInLast30Days,
                      })}
                    </p>
                  </div>
                  <p className="text-sm">
                    {t('restock.orderQuantity', {
                      count: suggestion.suggestedQuantity,
                    })}
                  </p>
                  {isOrdered ? (
                    <p className="rounded-xl bg-warning-surface p-3 text-sm font-semibold text-warning-text">
                      {t('restock.ordered')}
                    </p>
                  ) : (
                    <>
                      {suggestion.order?.status === 'received' && (
                        <p className="rounded-xl bg-brand-100 p-3 text-sm font-semibold text-brand-500">
                          {t('restock.lastReceived')}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={savingItemId === suggestion.item.id}
                        onClick={() =>
                          void markOrdered(
                            suggestion.item.id,
                            suggestion.suggestedQuantity,
                          )
                        }
                        className="min-h-12 w-full rounded-xl border border-brand-500 font-semibold text-brand-500 disabled:opacity-50"
                      >
                        {savingItemId === suggestion.item.id
                          ? t('restock.saving')
                          : suggestion.order?.status === 'received'
                            ? t('restock.markAgain')
                            : t('restock.markOrdered')}
                      </button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <MoverList
        title={t('restock.fast')}
        items={movers.fast}
        sales={data.sales}
        now={now}
      />
      <MoverList
        title={t('restock.slow')}
        items={movers.slow}
        sales={data.sales}
        now={now}
      />
    </section>
  )
}

function MoverList({
  title,
  items,
  sales,
  now,
}: {
  title: string
  items: BatchItem[]
  sales: Sale[]
  now: Date
}) {
  const { t } = useTranslation()
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - 30)
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">{title}</h2>
      {items.length === 0 ? (
        <p className="rounded-2xl bg-surface p-4 text-sm text-muted">
          {t('restock.noItems')}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const quantity = sales
              .filter(
                (sale) =>
                  sale.itemId === item.id &&
                  !sale.isDeleted &&
                  sale.date >= cutoff &&
                  sale.date <= now,
              )
              .reduce((sum, sale) => sum + sale.quantity, 0)
            return (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-surface p-4"
              >
                <span>
                  <span className="block font-semibold">{itemLabel(item)}</span>
                  <span className="text-sm text-muted">
                    {t('restock.piecesLeft', {
                      count: item.quantityRemaining,
                    })}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-bold">
                    {t('restock.sold', { count: quantity })}
                  </span>
                  <span className="text-sm text-muted">
                    {t('restock.days')}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
