import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PackingListFile as PackingListFileRecord } from '../../db'
import { PackingListFiles } from './PackingListFiles'
import { Link, useParams } from 'react-router-dom'
import {
  batchProfit,
  listPackingListPhotos,
  repositories,
  softDeleteBatchItem,
  stockValueAtBP,
  stockValueAtSP,
  updateBatchItem,
} from '../../db'
import type {
  Batch,
  BatchItem,
  BatchItemInput,
  PackingListPhoto as PackingListPhotoRecord,
} from '../../db'
import { formatKes } from '../../i18n/formatKes'
import { PackingListImporter } from './PackingListImporter'
import { PackingListItems } from './PackingListItems'
import { createPackingListTemplateCsv } from './packingListImport'
import {
  PackingListManualEntry,
  type ManualPackingRow,
} from './PackingListManualEntry'
import { PackingListPhoto } from './PackingListPhoto'

interface PackingListData {
  batch: Batch | undefined
  items: BatchItem[]
  photos: PackingListPhotoRecord[]
  files: PackingListFileRecord[]
}

function createBlankRow(): ManualPackingRow {
  return {
    key: crypto.randomUUID(),
    name: '',
    category: '',
    quantity: '',
    buyingPrice: '',
    sellingPrice: '',
    marketPrice: '',
    restockLevel: '',
  }
}

function parseManualRows(rows: ManualPackingRow[]): {
  items: BatchItemInput[]
  errors: string[]
} {
  const items: BatchItemInput[] = []
  const errors: string[] = []

  rows.forEach((row, index) => {
    const number = index + 1
    const quantity = Number(row.quantity)
    const buyingPrice = Number(row.buyingPrice)
    const sellingPrice = Number(row.sellingPrice)
    const marketPrice =
      row.marketPrice.trim() === '' ? undefined : Number(row.marketPrice)
    const restockLevel =
      row.restockLevel.trim() === '' ? undefined : Number(row.restockLevel)

    if (!row.name.trim() || !row.category.trim()) {
      errors.push(`packing.invalidName:${number}`)
      return
    }
    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      row.quantity.trim() === ''
    ) {
      errors.push(`packing.invalidQuantity:${number}`)
      return
    }
    if (
      !Number.isFinite(buyingPrice) ||
      buyingPrice < 0 ||
      row.buyingPrice.trim() === '' ||
      !Number.isFinite(sellingPrice) ||
      sellingPrice < 0 ||
      row.sellingPrice.trim() === ''
    ) {
      errors.push(`packing.invalidPrices:${number}`)
      return
    }
    if (sellingPrice < buyingPrice) {
      errors.push(`packing.belowCost:${number}`)
      return
    }
    if (
      marketPrice !== undefined &&
      (!Number.isFinite(marketPrice) || marketPrice < 0)
    ) {
      errors.push(`packing.invalidMarket:${number}`)
      return
    }
    if (
      restockLevel !== undefined &&
      (!Number.isFinite(restockLevel) || restockLevel < 0)
    ) {
      errors.push(`packing.invalidRestock:${number}`)
      return
    }

    items.push({
      name: row.name.trim(),
      category: row.category.trim(),
      quantity,
      buyingPrice,
      sellingPrice,
      ...(marketPrice === undefined ? {} : { marketPrice }),
      ...(restockLevel === undefined ? {} : { restockLevel }),
    })
  })

  return { items, errors }
}

function downloadTemplate() {
  const csv = createPackingListTemplateCsv()
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'soko-book-packing-list-template.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function PackingListPage() {
  const { t } = useTranslation()
  const { batchId: batchIdParam } = useParams()
  const batchId = Number(batchIdParam)
  const [data, setData] = useState<PackingListData>({
    batch: undefined,
    items: [],
    photos: [],
    files: [],
  })
  const [loadError, setLoadError] = useState<string | null>(null)
  const [rows, setRows] = useState<ManualPackingRow[]>([createBlankRow()])
  const [isSavingManual, setIsSavingManual] = useState(false)
  const [manualError, setManualError] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)

  function openPackingListFile(file: PackingListFileRecord) {
    const url = URL.createObjectURL(file.data)
    const opened = window.open(url, '_blank', 'noopener')
    if (!opened) {
      // Popup blocked (common on mobile): fall back to a download.
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.filename
      anchor.click()
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function deletePackingListFile(file: PackingListFileRecord) {
    if (
      !window.confirm(t('packing.deleteFileConfirm', { name: file.filename }))
    ) {
      return
    }
    try {
      await repositories.deletePackingListFile(file.id)
      setSaveNotice(t('packing.fileDeleted'))
    } catch {
      setPhotoError(t('packing.fileDeleteError'))
    }
  }

  useEffect(() => {
    if (!Number.isSafeInteger(batchId) || batchId <= 0) {
      return
    }
    const subscription = liveQuery(async () => {
      const [batch, items, photos, files] = await Promise.all([
        repositories
          .listBatches({ includeDeleted: true })
          .then((batches) =>
            batches.find((candidate) => candidate.id === batchId),
          ),
        repositories.listBatchItems(batchId),
        listPackingListPhotos(batchId),
        repositories.listPackingListFiles(batchId),
      ])
      return { batch, items, photos, files }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        setLoadError(null)
      },
      error: (cause: unknown) => {
        setLoadError(
          cause instanceof Error ? cause.message : t('packing.notFound'),
        )
      },
    })
    return () => subscription.unsubscribe()
  }, [batchId, t])

  const manualResult = useMemo(() => parseManualRows(rows), [rows])
  const draftCost = manualResult.items.reduce(
    (total, item) => total + item.quantity * item.buyingPrice,
    0,
  )
  const draftProfit = manualResult.items.reduce(
    (total, item) =>
      total + item.quantity * (item.sellingPrice - item.buyingPrice),
    0,
  )
  const currentCost = data.items.reduce(
    (total, item) => total + item.quantity * item.buyingPrice,
    0,
  )
  const currentProfit = batchProfit(data.items)
  const currentStockAtBP = stockValueAtBP(data.items)
  const currentStockAtSP = stockValueAtSP(data.items)

  function updateRow(
    key: string,
    field: keyof Omit<ManualPackingRow, 'key'>,
    value: string,
  ) {
    setRows((current) =>
      current.map((row) =>
        row.key === key ? { ...row, [field]: value } : row,
      ),
    )
    setManualError(null)
  }

  function duplicateRow(key: string) {
    const original = rows.find((row) => row.key === key)
    if (!original) {
      return
    }
    setRows((current) => [
      ...current,
      { ...original, key: crypto.randomUUID() },
    ])
  }

  async function saveItems(
    items: BatchItemInput[],
    source?: { file: File; rowsImported: number },
  ) {
    await repositories.createBatchItems(batchId, items)
    if (source) {
      // Storing the original file must never block saving the stock itself.
      await repositories
        .attachPackingListFile(batchId, source.file, source.rowsImported)
        .catch(() => undefined)
    }
    setSaveNotice(t('packing.added', { count: items.length }))
    window.setTimeout(() => setSaveNotice(null), 5000)
  }

  async function saveManualRows() {
    if (manualResult.errors.length > 0) {
      setManualError(
        manualResult.errors
          .map((error) => {
            const [key, number] = error.split(':')
            return t(key, { number })
          })
          .join(' '),
      )
      return
    }
    if (manualResult.items.length === 0) {
      setManualError(t('packing.addOne'))
      return
    }
    setIsSavingManual(true)
    setManualError(null)
    try {
      await saveItems(manualResult.items)
      setRows([createBlankRow()])
    } catch {
      setManualError(t('packing.saveError'))
    } finally {
      setIsSavingManual(false)
    }
  }

  if (!Number.isSafeInteger(batchId) || batchId <= 0 || loadError) {
    return (
      <section className="space-y-4">
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-4 text-danger-text"
        >
          {loadError ?? t('packing.notFound')}
        </p>
        <Link
          to="/stock"
          className="inline-flex min-h-12 items-center font-semibold text-brand-500"
        >
          {t('packing.backStock')}
        </Link>
      </section>
    )
  }
  if (!data.batch) {
    return <p role="status">{t('packing.loading')}</p>
  }
  if (data.batch.isDeleted) {
    return <p role="alert">{t('packing.deleted')}</p>
  }

  return (
    <section className="space-y-7">
      <div>
        <Link
          to="/stock"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-brand-500"
        >
          {t('packing.backStock')}
        </Link>
        <h1 className="text-2xl font-bold">{data.batch.name}</h1>
        <p className="mt-1 text-sm text-muted">{t('packing.title')}</p>
      </div>

      <section
        className="grid grid-cols-2 gap-3"
        aria-label={t('packing.totals')}
      >
        <div className="rounded-2xl bg-surface p-4">
          <p className="text-sm text-muted">{t('packing.buyingCost')}</p>
          <p className="mt-1 font-bold">{formatKes(currentCost + draftCost)}</p>
        </div>
        <div className="rounded-2xl bg-brand-100 p-4">
          <p className="text-sm text-muted">{t('packing.expectedProfit')}</p>
          <p className="mt-1 font-bold">
            {currentProfit === null
              ? '—'
              : formatKes(currentProfit + draftProfit)}
          </p>
        </div>
        <div className="rounded-2xl bg-surface p-4">
          <p className="text-sm text-muted">{t('packing.valueAtBP')}</p>
          <p className="mt-1 font-bold">{formatKes(currentStockAtBP ?? 0)}</p>
        </div>
        <div className="rounded-2xl bg-surface p-4">
          <p className="text-sm text-muted">{t('packing.valueAtSP')}</p>
          <p className="mt-1 font-bold">{formatKes(currentStockAtSP ?? 0)}</p>
        </div>
      </section>
      <p className="text-sm text-muted">{t('packing.expectedHelp')}</p>

      <PackingListFiles
        files={data.files}
        onOpen={openPackingListFile}
        onDelete={(file) => void deletePackingListFile(file)}
      />

      <PackingListManualEntry
        rows={rows}
        isSaving={isSavingManual}
        onChange={updateRow}
        onAdd={() => setRows((current) => [...current, createBlankRow()])}
        onDuplicate={duplicateRow}
        onRemove={(key) =>
          setRows((current) => current.filter((row) => row.key !== key))
        }
        onSave={() => void saveManualRows()}
      />
      {manualError && (
        <p
          role="alert"
          className="-mt-5 rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
        >
          {manualError}
        </p>
      )}
      {saveNotice && (
        <p
          role="status"
          className="-mt-5 rounded-xl bg-brand-100 p-3 text-sm text-brand-500"
        >
          {saveNotice}
        </p>
      )}

      <PackingListItems
        items={data.items}
        onSave={(id, changes) => updateBatchItem(id, changes)}
        onDelete={(id) => softDeleteBatchItem(id)}
      />

      <PackingListImporter onImported={saveItems} />
      <button
        type="button"
        onClick={downloadTemplate}
        className="min-h-12 w-full rounded-xl border border-brand-500 bg-surface px-4 font-semibold text-brand-500"
      >
        {t('packing.template')}
      </button>

      {photoError && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
        >
          {photoError}
        </p>
      )}
      <PackingListPhoto
        batchId={batchId}
        photos={data.photos}
        onError={setPhotoError}
      />
    </section>
  )
}
