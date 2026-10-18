import { liveQuery } from 'dexie'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  repositories,
  type BatchItem,
  type IncomingDelivery,
  type IncomingDeliveryItem,
} from '../../db'
import { formatKes } from '../../i18n/formatKes'
import { IncomingDeliveryUpload } from './IncomingDeliveryUpload'

interface IncomingData {
  deliveries: IncomingDelivery[]
  items: BatchItem[]
}

interface DeliveryDetailData {
  delivery?: IncomingDelivery
  rows: IncomingDeliveryItem[]
  existingItems: BatchItem[]
}

interface ReceiveDraft {
  receivedQuantity: string
  sellingPrice: string
  piecesPerUnit: string
  matchedItemId: string
}

function createDraft(row: IncomingDeliveryItem): ReceiveDraft {
  return {
    receivedQuantity: String(row.listedQuantity),
    sellingPrice:
      row.sellingPrice === undefined ? '' : String(row.sellingPrice),
    piecesPerUnit:
      row.piecesPerUnit === undefined ? '' : String(row.piecesPerUnit),
    matchedItemId:
      row.matchedItemId === undefined ? '' : String(row.matchedItemId),
  }
}

function formatDate(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'sw' ? 'sw-KE' : 'en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function IncomingDeliveryList() {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState<IncomingData>({
    deliveries: [],
    items: [],
  })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [deliveries, items] = await Promise.all([
        repositories.listIncomingDeliveries(),
        repositories.listBatchItems(),
      ])
      return { deliveries, items }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        setError(null)
      },
      error: (cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : t('incoming.loadListError'),
        )
      },
    })
    return () => subscription.unsubscribe()
  }, [t])

  return (
    <section className="space-y-6">
      <div>
        <Link
          to="/stock"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-[#087f4b]"
        >
          {t('packing.backStock')}
        </Link>
        <h1 className="text-2xl font-bold">{t('incoming.title')}</h1>
        <p className="mt-1 text-sm text-[#5d6e62]">
          {t('incoming.checkArrived')}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[#fff0e6] p-3 text-[#8a3d00]">
          {error}
        </p>
      )}

      <IncomingDeliveryUpload
        existingItems={data.items}
        onSaved={() => setError(null)}
      />

      <section className="space-y-3" aria-labelledby="saved-deliveries-heading">
        <h2 id="saved-deliveries-heading" className="text-xl font-bold">
          {t('incoming.listTitle')}
        </h2>
        {data.deliveries.length === 0 ? (
          <p className="rounded-xl bg-white p-4 text-sm text-[#5d6e62]">
            {t('incoming.none')}
          </p>
        ) : (
          <ul className="space-y-3">
            {data.deliveries.map((delivery) => {
              const displayStatus =
                delivery.status === 'received'
                  ? t('incoming.received')
                  : t('incoming.waiting')
              return (
                <li key={delivery.id}>
                  <Link
                    to={`/receiving/${delivery.id}`}
                    className="block min-h-12 rounded-2xl bg-white p-4 focus:outline-none focus:ring-2 focus:ring-[#087f4b]"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span>
                        <span className="block font-bold">
                          {delivery.reference}
                        </span>
                        <span className="mt-1 block text-sm text-[#5d6e62]">
                          {delivery.supplier} ·{' '}
                          {formatDate(delivery.date, i18n.language)}
                        </span>
                      </span>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          delivery.status === 'received'
                            ? 'bg-[#e5f2eb] text-[#087f4b]'
                            : 'bg-[#fff4d6] text-[#704b00]'
                        }`}
                      >
                        {displayStatus}
                      </span>
                    </span>
                    <span className="mt-2 block text-lg font-bold">
                      {formatKes(delivery.totalCost ?? 0)}
                    </span>
                    <span className="mt-1 block text-sm text-[#5d6e62]">
                      {delivery.fileName}
                      {delivery.duplicateImport
                        ? ` · ${t('incoming.sameFile')}`
                        : ''}
                    </span>
                    <span className="mt-2 flex min-h-12 items-center justify-between border-t border-[#edf1ed] pt-2 font-semibold text-[#087f4b]">
                      <span>
                        {delivery.status === 'received'
                          ? t('incoming.receivedQuantities')
                          : t('incoming.reviewReceive')}
                      </span>
                      <span aria-hidden="true">›</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </section>
  )
}

function IncomingDeliveryDetail() {
  const { t, i18n } = useTranslation()
  const { deliveryId: deliveryIdParam } = useParams()
  const navigate = useNavigate()
  const deliveryId = Number(deliveryIdParam)
  const [data, setData] = useState<DeliveryDetailData>({
    rows: [],
    existingItems: [],
  })
  const [drafts, setDrafts] = useState<Record<number, ReceiveDraft>>({})
  const draftsDeliveryId = useRef<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isReceiving, setIsReceiving] = useState(false)

  useEffect(() => {
    if (!Number.isSafeInteger(deliveryId) || deliveryId <= 0) return
    const subscription = liveQuery(async () => {
      const [delivery, rows, existingItems] = await Promise.all([
        repositories.getIncomingDelivery(deliveryId),
        repositories.listIncomingDeliveryItems(deliveryId),
        repositories.listBatchItems(),
      ])
      return { delivery, rows, existingItems }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        if (draftsDeliveryId.current !== deliveryId) {
          draftsDeliveryId.current = deliveryId
          setDrafts(
            Object.fromEntries(
              nextData.rows.map((row) => [row.id, createDraft(row)]),
            ),
          )
        }
        setError(null)
      },
      error: (cause: unknown) => {
        setError(
          cause instanceof Error
            ? cause.message
            : t('incoming.loadDeliveryError'),
        )
      },
    })
    return () => subscription.unsubscribe()
  }, [deliveryId, t])

  function updateDraft(rowId: number, changes: Partial<ReceiveDraft>) {
    setDrafts((current) => ({
      ...current,
      [rowId]: { ...current[rowId], ...changes },
    }))
    setError(null)
  }

  function acceptAllListed() {
    setDrafts((current) =>
      Object.fromEntries(
        data.rows.map((row) => [
          row.id,
          {
            ...createDraft(row),
            ...current[row.id],
            receivedQuantity: String(row.listedQuantity),
          },
        ]),
      ),
    )
  }

  async function receive() {
    if (!data.delivery || data.delivery.status !== 'pending') return
    const receiveRows = data.rows.map((row) => {
      const draft = drafts[row.id] ?? createDraft(row)
      return {
        id: row.id,
        receivedQuantity: Number(draft.receivedQuantity),
        sellingPrice: Number(draft.sellingPrice),
        ...(draft.piecesPerUnit.trim()
          ? { piecesPerUnit: Number(draft.piecesPerUnit) }
          : {}),
        ...(draft.matchedItemId
          ? { matchedItemId: Number(draft.matchedItemId) }
          : {}),
      }
    })
    for (const row of receiveRows) {
      if (
        !Number.isInteger(row.receivedQuantity) ||
        !Number.isFinite(row.receivedQuantity) ||
        row.receivedQuantity < 0
      ) {
        setError(t('incoming.validation.wholeQuantity'))
        return
      }
      if (!Number.isFinite(row.sellingPrice) || row.sellingPrice < 0) {
        setError(t('incoming.validation.sellingPriceRequired'))
        return
      }
      if (data.delivery.quantityUnit !== 'bale') {
        const listedRow = data.rows.find((item) => item.id === row.id)
        if (listedRow && row.sellingPrice < listedRow.buyingPrice) {
          setError(t('incoming.validation.spAtLeastBp'))
          return
        }
      } else if (
        row.receivedQuantity > 0 &&
        row.piecesPerUnit &&
        row.sellingPrice <
          (data.rows.find((item) => item.id === row.id)?.buyingPrice ?? 0) /
            row.piecesPerUnit
      ) {
        setError(t('incoming.validation.spEachAtLeastBp'))
        return
      }
    }
    if (
      data.delivery.quantityUnit === 'bale' &&
      receiveRows.some(
        (row) =>
          row.receivedQuantity > 0 &&
          (!row.piecesPerUnit ||
            !Number.isInteger(row.piecesPerUnit) ||
            row.piecesPerUnit < 1),
      )
    ) {
      setError(t('incoming.validation.piecesPerBale'))
      return
    }

    setIsReceiving(true)
    setError(null)
    try {
      await repositories.receiveIncomingDelivery(deliveryId, receiveRows)
      navigate('/receiving')
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t('incoming.receiveError'),
      )
    } finally {
      setIsReceiving(false)
    }
  }

  if (!Number.isSafeInteger(deliveryId) || deliveryId <= 0) {
    return <p role="alert">{t('incoming.found')}</p>
  }
  if (error && !data.delivery) return <p role="alert">{error}</p>
  if (!data.delivery) return <p role="status">{t('incoming.loading')}</p>

  const delivery = data.delivery
  const hasReceived = delivery.status === 'received'
  const receivedCost = data.rows.reduce((sum, row) => {
    const receivedCount = row.receivedQuantity ?? row.listedQuantity
    return sum + receivedCount * row.buyingPrice
  }, delivery.extraCosts)

  return (
    <section className="space-y-5">
      <div>
        <Link
          to="/receiving"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-[#087f4b]"
        >
          {t('incoming.back')}
        </Link>
        <h1 className="text-2xl font-bold">{delivery.reference}</h1>
        <p className="mt-1 text-sm text-[#5d6e62]">
          {delivery.supplier} · {formatDate(delivery.date, i18n.language)}
        </p>
      </div>

      <div className="rounded-2xl bg-white p-4">
        <p className="text-sm text-[#5d6e62]">{t('incoming.listedCost')}</p>
        <p className="mt-1 text-2xl font-bold">
          {formatKes(delivery.totalCost ?? 0)}
        </p>
        {delivery.containerNumber && (
          <p className="mt-2 text-sm">
            {t('incoming.containerLabel', { number: delivery.containerNumber })}
          </p>
        )}
        {delivery.sealNumber && (
          <p className="text-sm">
            {t('incoming.sealLabel', { number: delivery.sealNumber })}
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            const objectUrl = URL.createObjectURL(delivery.originalFile)
            const link = document.createElement('a')
            link.href = objectUrl
            link.download = delivery.fileName
            link.click()
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
          }}
          className="mt-2 inline-flex min-h-12 items-center font-semibold text-[#087f4b]"
        >
          {t('incoming.download')}
        </button>
      </div>

      {hasReceived ? (
        <>
          <p className="rounded-xl bg-[#e5f2eb] p-4 font-semibold text-[#087f4b]">
            {t('incoming.totalReceived', { amount: formatKes(receivedCost) })}
          </p>
          <ul className="space-y-2">
            {data.rows.map((row) => {
              const receivedQuantity =
                row.receivedQuantity ?? row.listedQuantity
              const difference = receivedQuantity - row.listedQuantity
              return (
                <li key={row.id} className="rounded-xl bg-white p-4">
                  <p className="font-semibold">{row.name}</p>
                  <p className="mt-1 text-sm">
                    {t('incoming.listedReceived', {
                      listed: row.listedQuantity,
                      received: receivedQuantity,
                      unit: t(`incoming.${delivery.quantityUnit}s`),
                    })}
                  </p>
                  {difference !== 0 && (
                    <p className="mt-1 text-sm font-semibold text-[#8a3d00]">
                      {t('incoming.differenceRecorded', {
                        difference: `${difference > 0 ? '+' : ''}${difference}`,
                      })}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-bold">
              {t('incoming.actuallyArrived')}
            </h2>
            <button
              type="button"
              onClick={acceptAllListed}
              className="min-h-12 rounded-xl border border-[#087f4b] px-3 text-sm font-semibold text-[#087f4b]"
            >
              {t('incoming.acceptAll')}
            </button>
          </div>

          <ul className="space-y-3">
            {data.rows.map((row) => {
              const draft = drafts[row.id] ?? createDraft(row)
              const difference =
                Number(draft.receivedQuantity) - row.listedQuantity
              const piecesPerUnit = Number(draft.piecesPerUnit)
              const buyingPricePerPiece =
                delivery.quantityUnit === 'bale' && piecesPerUnit > 0
                  ? row.buyingPrice / piecesPerUnit
                  : row.buyingPrice
              const priceBelowCost =
                Number.isFinite(Number(draft.sellingPrice)) &&
                Number(draft.sellingPrice) < buyingPricePerPiece
              return (
                <li key={row.id} className="space-y-3 rounded-2xl bg-white p-4">
                  <div>
                    <p className="font-bold">{row.name}</p>
                    <p className="text-sm text-[#5d6e62]">
                      {row.section} · {row.code || row.category}
                    </p>
                    <p className="mt-1 text-sm">
                      {t('incoming.listedQuantity', {
                        quantity: row.listedQuantity,
                        unit: t(`incoming.${delivery.quantityUnit}s`),
                      })}
                    </p>
                  </div>

                  <label className="block text-sm font-semibold text-[#5d6e62]">
                    {t('incoming.receivedQuantity')}
                    <input
                      aria-label={t('incoming.receivedLabel', {
                        name: row.name,
                      })}
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={draft.receivedQuantity}
                      onChange={(event) =>
                        updateDraft(row.id, {
                          receivedQuantity: event.target.value,
                        })
                      }
                      className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-lg font-bold text-[#19291f]"
                    />
                  </label>
                  {difference !== 0 && Number.isFinite(difference) && (
                    <p className="text-sm font-semibold text-[#8a3d00]">
                      {t('incoming.difference', {
                        difference: `${difference > 0 ? '+' : ''}${difference}`,
                        unit: t(`incoming.${delivery.quantityUnit}s`),
                      })}
                    </p>
                  )}

                  {delivery.quantityUnit === 'bale' && (
                    <label className="block text-sm font-semibold text-[#5d6e62]">
                      {t('incoming.piecesPerBale')}
                      <input
                        aria-label={t('incoming.perBaleLabel', {
                          name: row.name,
                        })}
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        value={draft.piecesPerUnit}
                        onChange={(event) =>
                          updateDraft(row.id, {
                            piecesPerUnit: event.target.value,
                          })
                        }
                        className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
                      />
                    </label>
                  )}

                  <label className="block text-sm font-semibold text-[#5d6e62]">
                    {t('incoming.sellingPriceLabel')}
                    <input
                      aria-label={t('incoming.sellingPriceLabel')}
                      type="number"
                      min="0"
                      step="any"
                      value={draft.sellingPrice}
                      onChange={(event) =>
                        updateDraft(row.id, {
                          sellingPrice: event.target.value,
                        })
                      }
                      className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
                    />
                  </label>
                  {priceBelowCost && (
                    <p className="text-sm font-semibold text-[#8a3d00]">
                      {t('incoming.validation.spEachWithBp', {
                        amount: formatKes(buyingPricePerPiece),
                      })}
                    </p>
                  )}

                  <label className="block text-sm font-semibold text-[#5d6e62]">
                    {t('incoming.addToExisting')}
                    <select
                      aria-label={t('incoming.existingItemLabel', {
                        name: row.name,
                      })}
                      value={draft.matchedItemId}
                      onChange={(event) =>
                        updateDraft(row.id, {
                          matchedItemId: event.target.value,
                        })
                      }
                      className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
                    >
                      <option value="">{t('incoming.createNew')}</option>
                      {data.existingItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.supplierCode ??
                            item.code ??
                            t('incoming.noCode')}{' '}
                          · {item.supplierSection ?? item.category} ·{' '}
                          {formatKes(item.buyingPrice)} BP · {item.name} ·{' '}
                          {item.quantityRemaining} left
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-sm text-[#5d6e62]">
                    {t('incoming.supplierBp', {
                      amount: formatKes(row.buyingPrice),
                      unit: t(`incoming.${delivery.quantityUnit}s`),
                    })}
                  </p>
                </li>
              )
            })}
          </ul>

          <div className="rounded-2xl bg-[#e5f2eb] p-4">
            <p className="text-sm text-[#5d6e62]">
              {t('incoming.receivedValue')}
            </p>
            <p className="mt-1 text-2xl font-bold">{formatKes(receivedCost)}</p>
            <p className="mt-1 text-sm text-[#5d6e62]">
              {t('incoming.differencesSaved')}
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[#fff0e6] p-3 text-[#8a3d00]"
            >
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={isReceiving || data.rows.length === 0}
            onClick={() => void receive()}
            className="min-h-14 w-full rounded-xl bg-[#087f4b] px-4 font-bold text-white disabled:opacity-50"
          >
            {isReceiving
              ? t('incoming.receiving')
              : t('incoming.confirmReceive')}
          </button>
        </>
      )}
    </section>
  )
}

export function IncomingDeliveriesPage() {
  const { deliveryId } = useParams()
  return deliveryId === undefined ? (
    <IncomingDeliveryList />
  ) : (
    <IncomingDeliveryDetail />
  )
}
