import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { marginPercent, profitPerPiece, repositories } from '../../db'
import type { Batch, BatchItem, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'
import {
  calculateGeneralStockTotals,
  matchesGeneralStockFilter,
  type GeneralStockFilter,
} from './generalStockMetrics'
import { SLOW_STOCK_DAYS } from './stockMetrics'

interface GeneralStockData {
  batches: Batch[]
  items: BatchItem[]
  sales: Sale[]
}

interface GeneralStockItem {
  batch: Batch
  item: BatchItem
  lastSoldAt: Date | null
}

export function GeneralStockPage() {
  const { t } = useTranslation()
  const [data, setData] = useState<GeneralStockData>({
    batches: [],
    items: [],
    sales: [],
  })
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<GeneralStockFilter>('all')
  const [error, setError] = useState<string | null>(null)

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

  const allItems = useMemo<GeneralStockItem[]>(() => {
    const batchById = new Map(data.batches.map((batch) => [batch.id, batch]))
    return data.items.flatMap((item) => {
      const batch = batchById.get(item.batchId)
      if (!batch) return []
      const itemSales = data.sales.filter(
        (sale) => sale.itemId === item.id && !sale.isDeleted,
      )
      const lastSoldAt =
        itemSales.reduce<Date | null>(
          (latest, sale) =>
            latest === null || sale.date > latest ? sale.date : latest,
          null,
        ) ?? null
      return [{ batch, item, lastSoldAt }]
    })
  }, [data])

  const totals = useMemo(
    () => calculateGeneralStockTotals(data.items),
    [data.items],
  )

  const visibleGroups = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase()
    const grouped = new Map<string, GeneralStockItem[]>()

    for (const entry of allItems) {
      if (!matchesGeneralStockFilter(filter, entry.item, entry.lastSoldAt)) {
        continue
      }
      const searchableText =
        `${entry.item.name} ${entry.item.category} ${entry.batch.name}`.toLocaleLowerCase()
      if (normalizedSearch && !searchableText.includes(normalizedSearch)) {
        continue
      }
      const group = grouped.get(entry.item.category) ?? []
      group.push(entry)
      grouped.set(entry.item.category, group)
    }

    return [...grouped.entries()].sort(([left], [right]) =>
      left.localeCompare(right),
    )
  }, [allItems, filter, search])

  const filterOptions: { key: GeneralStockFilter; label: string }[] = [
    { key: 'all', label: t('stock.all') },
    { key: 'low', label: t('stock.low') },
    { key: 'slow', label: t('stock.slowMoving') },
  ]

  return (
    <section className="space-y-5">
      <div>
        <Link
          to="/stock"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-[#087f4b]"
        >
          {t('stock.generalBack')}
        </Link>
        <h1 className="text-2xl font-bold">{t('stock.general')}</h1>
        <p className="mt-1 text-sm text-[#5d6e62]">{t('stock.generalHelp')}</p>
      </div>

      <section
        aria-label={t('stock.totals')}
        className="grid grid-cols-1 gap-3"
      >
        <div className="rounded-2xl bg-[#087f4b] p-4 text-white">
          <p className="text-sm">{t('stock.valueAtBP')}</p>
          <p className="mt-1 text-3xl font-bold">
            {totals.valueAtBP === null ? '—' : formatKes(totals.valueAtBP)}
          </p>
          <p className="mt-1 text-sm text-white/80">
            {t('stock.whatStockCost')}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white p-4">
            <p className="text-sm text-[#5d6e62]">{t('stock.valueAtSP')}</p>
            <p className="mt-1 text-xl font-bold">
              {totals.valueAtSP === null ? '—' : formatKes(totals.valueAtSP)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#e5f2eb] p-4">
            <p className="text-sm text-[#5d6e62]">
              {t('stock.expectedProfit')}
            </p>
            <p className="mt-1 text-xl font-bold">
              {totals.expectedProfit === null
                ? '—'
                : formatKes(totals.expectedProfit)}
            </p>
          </div>
        </div>
        <p className="text-xs text-[#5d6e62]">
          {t('stock.expectedProfitHelp')}
        </p>
      </section>

      {error && (
        <p role="alert" className="rounded-xl bg-[#fff0e6] p-3 text-[#8a3d00]">
          {error}
        </p>
      )}

      <label className="block text-sm font-semibold text-[#5d6e62]">
        {t('stock.searchLabel')}
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('stock.searchPlaceholder')}
          className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-white px-4 text-base font-normal text-[#19291f]"
        />
      </label>

      <div
        aria-label={t('stock.filterItems')}
        className="grid grid-cols-3 rounded-xl bg-[#e7ece7] p-1"
      >
        {filterOptions.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`min-h-12 rounded-lg px-2 text-sm font-semibold ${
              filter === key
                ? 'bg-white text-[#087f4b] shadow-sm'
                : 'text-[#5d6e62]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {visibleGroups.length === 0 ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-[#5d6e62]">
          {allItems.length === 0 ? t('stock.noItems') : t('stock.noMatch')}
        </p>
      ) : (
        <div className="space-y-5">
          {visibleGroups.map(([category, entries]) => (
            <section
              key={category}
              className="space-y-2"
              aria-labelledby={`category-${encodeURIComponent(category)}`}
            >
              <h2
                id={`category-${encodeURIComponent(category)}`}
                className="text-lg font-bold"
              >
                {category}
              </h2>
              <ul className="space-y-2">
                {entries.map(({ batch, item, lastSoldAt }) => {
                  const margin = marginPercent(
                    item.buyingPrice,
                    item.sellingPrice,
                  )
                  const itemProfit = profitPerPiece(
                    item.buyingPrice,
                    item.sellingPrice,
                  )
                  return (
                    <li key={item.id}>
                      <Link
                        to={`/stock/${batch.id}/packing-list`}
                        className="block min-h-12 rounded-2xl bg-white p-4 focus:outline-none focus:ring-2 focus:ring-[#087f4b]"
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span>
                            <span className="block font-bold">{item.name}</span>
                            <span className="mt-1 block text-sm text-[#5d6e62]">
                              {item.quantityRemaining} left · {batch.name}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-lg font-bold">
                              {margin === null ? '—' : `${margin.toFixed(1)}%`}
                            </span>
                            <span className="block text-xs text-[#5d6e62]">
                              {t('stock.margin')}
                            </span>
                          </span>
                        </span>
                        <span className="mt-3 grid grid-cols-3 gap-2 border-t border-[#edf1ed] pt-3 text-sm">
                          <span>
                            <span className="block text-xs text-[#5d6e62]">
                              {t('stock.bpEach')}
                            </span>
                            <span className="font-semibold">
                              {formatKes(item.buyingPrice)}
                            </span>
                          </span>
                          <span>
                            <span className="block text-xs text-[#5d6e62]">
                              {t('stock.spEach')}
                            </span>
                            <span className="font-semibold">
                              {formatKes(item.sellingPrice)}
                            </span>
                          </span>
                          <span>
                            <span className="block text-xs text-[#5d6e62]">
                              {t('stock.profitEach')}
                            </span>
                            <span className="font-semibold">
                              {itemProfit === null
                                ? '—'
                                : formatKes(itemProfit)}
                            </span>
                          </span>
                        </span>
                        {filter === 'slow' && (
                          <span className="mt-2 block text-xs text-[#704b00]">
                            {lastSoldAt
                              ? `Last sold ${new Intl.DateTimeFormat('en-KE', {
                                  day: 'numeric',
                                  month: 'short',
                                }).format(lastSoldAt)}`
                              : t('stock.noSalesInDays', {
                                  days: SLOW_STOCK_DAYS,
                                })}
                          </span>
                        )}
                        <span className="mt-2 block text-sm font-semibold text-[#087f4b]">
                          {t('stock.itemDetails')}
                        </span>
                        {item.restockLevel !== undefined && (
                          <span className="mt-1 block text-xs text-[#5d6e62]">
                            {t('stock.lowStockAt', {
                              count: item.restockLevel,
                            })}
                          </span>
                        )}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <p className="text-sm text-[#5d6e62]">{t('stock.marginSentence')}</p>
    </section>
  )
}
