import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  repositories,
  type BatchItem,
  type DeliveryQuantityUnit,
  type PackingListColumn,
  type PackingListColumnMapping,
} from '../../db'
import { formatKes } from '../../i18n/formatKes'
import {
  detectReceivingHeader,
  normalizeSupplierCode,
  parseCsvGrid,
  parseReceivingSheet,
  validateDeliveryRow,
  type ParsedDeliveryRow,
  type SpreadsheetRow,
} from './receivingImport'

interface IncomingDeliveryUploadProps {
  existingItems: BatchItem[]
  onSaved: () => void
}

interface WorkbookSheet {
  name: string
  rows: SpreadsheetRow[]
}

interface RowOverride {
  name?: string
  category?: string
  sellingPrice?: string
  matchedItemId?: number | null
  skipped?: boolean
}

const mappingFields: {
  key: PackingListColumn
}[] = [
  { key: 'name' },
  { key: 'code' },
  { key: 'category' },
  { key: 'section' },
  { key: 'quantity' },
  { key: 'buyingPrice' },
  { key: 'sellingPrice' },
  { key: 'amount' },
]

const receivingProblemKeys: Record<string, string> = {
  FILE_CHECK_UNAVAILABLE: 'incoming.fileCheckError',
  'This older Excel format cannot be read safely in the browser. Open it in Excel and save a copy as .xlsx or .csv.':
    'incoming.oldExcel',
  'Choose an .xlsx or .csv packing list.': 'incoming.chooseExcel',
  'This file has no readable sheets.': 'incoming.noSheets',
  'Could not find the header row. Check the sheet or choose another file.':
    'incoming.noHeader',
  'Could not read this file. Please try an Excel or CSV file.':
    'incoming.readError',
  'Quantity must be a number above zero.': 'incoming.validation.quantity',
  'BP must be a number at or above zero.': 'incoming.validation.buyingPrice',
  'Add an item name or code.': 'incoming.validation.name',
  'Enter an item name or code.': 'incoming.validation.name',
  'Enter a selling price.': 'incoming.validation.sellingPrice',
  'SP is below BP.': 'incoming.validation.spBelowBp',
  'This code appears more than once in this section. Keep both rows or fix a code.':
    'incoming.validation.duplicateCode',
  'This item name appears more than once in this section.':
    'incoming.validation.duplicateName',
}

function translateReceivingProblem(
  message: string,
  t: ReturnType<typeof useTranslation>['t'],
): string {
  const key = receivingProblemKeys[message]
  return key ? t(key) : message
}

function todayInputValue(): string {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

async function fingerprint(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('FILE_CHECK_UNAVAILABLE')
  }
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function normalizedName(name: string): string {
  return name.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
}

function priceChangeLabel(
  t: ReturnType<typeof useTranslation>['t'],
  label: 'BP' | 'SP',
  nextPrice: number | undefined,
  previousPrice: number,
): string | null {
  if (
    nextPrice === undefined ||
    previousPrice <= 0 ||
    nextPrice === previousPrice
  ) {
    return null
  }
  const percent = Math.round(
    ((nextPrice - previousPrice) / previousPrice) * 100,
  )
  return t('incoming.priceChange', {
    price: label,
    direction: t(percent > 0 ? 'incoming.up' : 'incoming.down'),
    percent: Math.abs(percent),
  })
}

function suggestedMatch(
  row: ParsedDeliveryRow,
  supplierKey: string,
  items: BatchItem[],
): BatchItem | undefined {
  if (row.warnings.some((warning) => warning.startsWith('This code appears'))) {
    return undefined
  }
  if (row.code) {
    const exact = items.find(
      (item) =>
        item.supplierKey === supplierKey &&
        normalizeSupplierCode(item.supplierCode ?? item.code) === row.code &&
        item.supplierSection?.toLocaleLowerCase() ===
          row.section.toLocaleLowerCase(),
    )
    if (exact) return exact
    if (row.code) return undefined
  }
  return items.find(
    (item) => normalizedName(item.name) === normalizedName(row.name),
  )
}

// The QTY header names the unit the numbers are counted in, so a trader
// scanning a long delivery can confirm it without checking the selector.
function quantityUnitLabelKey(unit: DeliveryQuantityUnit) {
  switch (unit) {
    case 'bale':
      return 'batch.bales'
    case 'bundle':
      return 'batch.bundles'
    default:
      return 'batch.pieces'
  }
}

export function IncomingDeliveryUpload({
  existingItems,
  onSaved,
}: IncomingDeliveryUploadProps) {
  const { t } = useTranslation()
  const [supplier, setSupplier] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileFingerprint, setFileFingerprint] = useState('')
  const [sheets, setSheets] = useState<WorkbookSheet[]>([])
  const [selectedSheet, setSelectedSheet] = useState(0)
  const [mapping, setMapping] = useState<PackingListColumnMapping>({})
  // Piece is the safe default: a supplier sheet's QTY column almost always
  // counts pieces, and defaulting to bales multiplies stock by the bale
  // size without the trader noticing.
  const [quantityUnit, setQuantityUnit] =
    useState<DeliveryQuantityUnit>('piece')
  const [reference, setReference] = useState('')
  const [deliveryDate, setDeliveryDate] = useState(todayInputValue)
  const [extraCostsText, setExtraCostsText] = useState('0')
  const [fileTotalText, setFileTotalText] = useState('')
  const [containerNumber, setContainerNumber] = useState('')
  const [sealNumber, setSealNumber] = useState('')
  const [markup, setMarkup] = useState('')
  const [overrides, setOverrides] = useState<Record<number, RowOverride>>({})
  const [itemNames, setItemNames] = useState<Record<string, string>>({})
  const [rememberedMapping, setRememberedMapping] =
    useState<PackingListColumnMapping>({})
  const [error, setError] = useState<string | null>(null)
  const [isReading, setIsReading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [confirmDuplicate, setConfirmDuplicate] = useState(false)

  const activeSheet = sheets[selectedSheet]
  const detected = useMemo(
    () => (activeSheet ? detectReceivingHeader(activeSheet.rows) : null),
    [activeSheet],
  )
  const parsed = useMemo(
    () =>
      activeSheet
        ? parseReceivingSheet(activeSheet.rows, mapping, itemNames)
        : null,
    [activeSheet, itemNames, mapping],
  )
  const rows = parsed?.rows ?? []
  const includedRows = rows.filter((row) => !overrides[row.sourceRow]?.skipped)
  const goodRows = includedRows.filter(
    (row) =>
      validateDeliveryRow(
        row,
        {
          name: overrides[row.sourceRow]?.name,
          sellingPrice: overrides[row.sourceRow]?.sellingPrice,
        },
        quantityUnit,
      ).length === 0,
  )
  const problemRows = includedRows.length - goodRows.length
  const extraCosts = Number(extraCostsText)
  const lineTotal = goodRows.reduce((sum, row) => {
    const listedAmount = row.listedAmount
    return sum + (listedAmount ?? row.listedQuantity * row.buyingPrice)
  }, 0)
  const deliveryTotal =
    lineTotal +
    (Number.isFinite(extraCosts) && extraCosts >= 0 ? extraCosts : 0)
  const fileTotal = fileTotalText.trim() ? Number(fileTotalText) : undefined
  const totalMatches =
    fileTotal === undefined
      ? (parsed?.totalMatches ?? null)
      : Math.abs(deliveryTotal - fileTotal) < 0.01
  const supplierKey = supplier.trim().toLocaleLowerCase()

  async function readFile(nextFile: File | undefined) {
    if (!nextFile) return
    setError(null)
    setIsReading(true)
    setConfirmDuplicate(false)
    setOverrides({})
    setFile(nextFile)
    try {
      const fileId = await fingerprint(nextFile)
      let nextSheets: WorkbookSheet[]
      if (nextFile.name.toLocaleLowerCase().endsWith('.csv')) {
        nextSheets = [
          {
            name: nextFile.name.replace(/\.csv$/i, ''),
            rows: parseCsvGrid(await nextFile.text()),
          },
        ]
      } else if (/\.xlsx$/i.test(nextFile.name)) {
        const { default: readExcelFile } =
          await import('read-excel-file/browser')
        const workbook = await readExcelFile(nextFile)
        nextSheets = workbook.map((sheet) => ({
          name: sheet.sheet,
          rows: sheet.data as SpreadsheetRow[],
        }))
      } else if (/\.xls$/i.test(nextFile.name)) {
        throw new Error(t('incoming.oldExcel'))
      } else {
        throw new Error(t('incoming.chooseExcel'))
      }
      if (nextSheets.length === 0) {
        throw new Error(t('incoming.noSheets'))
      }
      setSheets(nextSheets)
      setSelectedSheet(0)
      setFileFingerprint(fileId)
      const preferences =
        await repositories.getSupplierImportPreferences(supplier)
      const firstHeader = detectReceivingHeader(nextSheets[0].rows)
      const headers = firstHeader?.headers ?? []
      const validSavedMapping = Object.fromEntries(
        Object.entries(preferences?.mapping ?? {}).filter(
          ([, value]) => value && headers.includes(value),
        ),
      ) as PackingListColumnMapping
      const suggested = firstHeader?.mapping ?? {}
      setMapping({ ...suggested, ...validSavedMapping })
      setRememberedMapping(preferences?.mapping ?? {})
      setItemNames(preferences?.itemNames ?? {})
      setReference(
        firstHeader
          ? (nextSheets[0].rows
              .slice(0, firstHeader.rowIndex)
              .flatMap((row) => row.map((cell) => String(cell ?? '').trim()))
              .find(Boolean) ?? nextFile.name.replace(/\.[^.]+$/, ''))
          : nextFile.name.replace(/\.[^.]+$/, ''),
      )
      const firstParse = parseReceivingSheet(nextSheets[0].rows)
      setContainerNumber(firstParse?.containerNumber ?? '')
      setSealNumber(firstParse?.sealNumber ?? '')
      setExtraCostsText(String(firstParse?.extraCosts ?? 0))
      setFileTotalText(
        firstParse?.fileTotal === undefined ? '' : String(firstParse.fileTotal),
      )
      if (!firstHeader) {
        throw new Error(t('incoming.noHeader'))
      }
    } catch (cause) {
      setSheets([])
      setFileFingerprint('')
      setError(
        cause instanceof Error
          ? translateReceivingProblem(cause.message, t)
          : t('incoming.readError'),
      )
    } finally {
      setIsReading(false)
    }
  }

  async function loadSupplierPreferences() {
    if (!supplier.trim()) return
    try {
      const preferences =
        await repositories.getSupplierImportPreferences(supplier)
      if (!preferences) return
      setRememberedMapping(preferences.mapping)
      setItemNames(preferences.itemNames)
      if (activeSheet) {
        const header = detectReceivingHeader(activeSheet.rows)
        if (!header) return
        const valid = Object.fromEntries(
          Object.entries(preferences.mapping).filter(
            ([, value]) => value && header.headers.includes(value),
          ),
        ) as PackingListColumnMapping
        setMapping({ ...header.mapping, ...valid })
      }
    } catch {
      setError(t('incoming.preferencesError'))
    }
  }

  function updateRow(sourceRow: number, changes: RowOverride) {
    setOverrides((current) => ({
      ...current,
      [sourceRow]: { ...current[sourceRow], ...changes },
    }))
  }

  function applyMarkup() {
    const percent = Number(markup)
    if (!Number.isFinite(percent) || percent < 0) {
      setError(t('incoming.markupError'))
      return
    }
    setOverrides((current) => {
      const next = { ...current }
      for (const row of rows) {
        next[row.sourceRow] = {
          ...next[row.sourceRow],
          sellingPrice: String(
            Math.round(row.buyingPrice * (1 + percent / 100)),
          ),
        }
      }
      return next
    })
    setError(null)
  }

  async function saveDelivery(allowDuplicate = false) {
    if (!supplier.trim()) {
      setError(t('incoming.supplierError'))
      return
    }
    if (!reference.trim()) {
      setError(t('incoming.referenceError'))
      return
    }
    if (!file || !activeSheet || !parsed || goodRows.length === 0) {
      setError(t('incoming.rowsError'))
      return
    }
    if (problemRows > 0) {
      setError(t('incoming.everyRowError'))
      return
    }
    if (!deliveryDate || !Number.isFinite(new Date(deliveryDate).getTime())) {
      setError(t('incoming.dateError'))
      return
    }
    if (!Number.isFinite(extraCosts) || extraCosts < 0) {
      setError(t('incoming.costsError'))
      return
    }

    setIsSaving(true)
    setError(null)
    try {
      const aliases = { ...itemNames }
      const deliveryRows = goodRows.map((row) => {
        const override = overrides[row.sourceRow]
        const name = override?.name?.trim() || row.name
        const hasDescription =
          override?.name !== undefined
            ? Boolean(override.name.trim())
            : row.hasDescription
        if (row.code) {
          const descriptionKey = `${row.section.toLocaleLowerCase()}|${row.code}`
          if (hasDescription) {
            aliases[descriptionKey] = name
          } else {
            delete aliases[descriptionKey]
          }
        }
        const hasMatchOverride =
          override !== undefined && Object.hasOwn(override, 'matchedItemId')
        const match = hasMatchOverride
          ? override.matchedItemId == null
            ? undefined
            : existingItems.find((item) => item.id === override.matchedItemId)
          : suggestedMatch(row, supplierKey, existingItems)
        const sellingPrice = Number(override?.sellingPrice ?? row.sellingPrice)
        return {
          ...(row.code ? { code: row.code } : {}),
          section: row.section,
          name,
          hasDescription,
          category: override?.category?.trim() || row.category,
          listedQuantity: row.listedQuantity,
          buyingPrice: row.buyingPrice,
          sellingPrice,
          ...(row.listedAmount === undefined
            ? {}
            : { listedAmount: row.listedAmount }),
          ...(match ? { matchedItemId: match.id } : {}),
        }
      })
      await repositories.saveSupplierImportPreferences({
        supplierKey,
        supplier: supplier.trim(),
        mapping,
        itemNames: aliases,
      })
      await repositories.createIncomingDelivery({
        supplier: supplier.trim(),
        supplierKey,
        reference: reference.trim(),
        date: new Date(`${deliveryDate}T00:00:00`),
        quantityUnit,
        totalCost: deliveryTotal,
        extraCosts,
        ...(containerNumber ? { containerNumber } : {}),
        ...(sealNumber ? { sealNumber } : {}),
        fileName: file.name,
        originalFile: new Blob([await file.arrayBuffer()], {
          type: file.type || 'application/octet-stream',
        }),
        fingerprint: fileFingerprint,
        rows: deliveryRows,
        confirmDuplicate: allowDuplicate,
      })
      setFile(null)
      setSheets([])
      setFileFingerprint('')
      setConfirmDuplicate(false)
      onSaved()
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : t('incoming.uploadError')
      if (message.includes('already imported')) {
        setConfirmDuplicate(true)
        setError(t('incoming.sameFile'))
      } else {
        setError(translateReceivingProblem(message, t))
      }
    } finally {
      setIsSaving(false)
    }
  }

  const headers =
    activeSheet && detected
      ? detected.headers
      : (activeSheet?.rows[0]?.map((cell) => String(cell ?? '')) ?? [])

  return (
    <section className="space-y-4" aria-labelledby="incoming-upload-heading">
      <div>
        <h2 id="incoming-upload-heading" className="text-xl font-bold">
          {t('incoming.add')}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t('incoming.stockAfterConfirm')}
        </p>
      </div>

      <label className="block text-sm font-semibold text-muted">
        {t('incoming.supplier')}
        <input
          value={supplier}
          onChange={(event) => setSupplier(event.target.value)}
          onBlur={() => void loadSupplierPreferences()}
          placeholder={t('incoming.supplierName')}
          className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface px-3 text-base font-normal text-ink"
        />
      </label>

      {/* The file input is disabled until a supplier is named, because the
          supplier keys the saved column choices and duplicate detection. The
          label must show that: styled as active it looks tappable but does
          nothing, which reads as a broken button. */}
      <label
        className={`flex min-h-12 items-center justify-center rounded-xl px-4 text-center font-semibold ${
          supplier.trim()
            ? 'cursor-pointer border border-brand-500 bg-surface text-brand-500'
            : 'border border-dashed border-line-strong bg-surface-muted text-muted'
        }`}
      >
        {isReading
          ? t('incoming.reading')
          : file
            ? t('incoming.chooseAnother', { filename: file.name })
            : supplier.trim()
              ? t('incoming.chooseFile')
              : t('incoming.chooseFileAfterSupplier')}
        <input
          type="file"
          accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
          disabled={isReading || !supplier.trim()}
          onChange={(event) => {
            void readFile(event.target.files?.[0])
            event.target.value = ''
          }}
          className="sr-only"
        />
      </label>
      {!supplier.trim() && (
        <p className="flex items-start gap-2 text-sm text-muted">
          <span aria-hidden="true" className="mt-0.5 font-bold text-brand-500">
            1
          </span>
          <span>{t('incoming.supplierFirst')}</span>
        </p>
      )}

      {file && sheets.length > 0 && (
        <div className="space-y-4 rounded-2xl bg-surface p-4">
          {sheets.length > 1 && (
            <label className="block text-sm font-semibold text-muted">
              {t('incoming.sheet')}
              <select
                value={selectedSheet}
                onChange={(event) => {
                  const next = Number(event.target.value)
                  setSelectedSheet(next)
                  const nextHeader = detectReceivingHeader(sheets[next].rows)
                  if (nextHeader) {
                    setMapping({ ...nextHeader.mapping, ...rememberedMapping })
                  }
                }}
                className="mt-1 min-h-12 w-full rounded-xl border border-line-strong px-3 text-base text-ink"
              >
                {sheets.map((sheet, index) => (
                  <option key={sheet.name} value={index}>
                    {sheet.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold text-muted">
              {t('incoming.reference')}
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
              />
            </label>
            <label className="text-sm font-semibold text-muted">
              {t('incoming.date')}
              <input
                type="date"
                value={deliveryDate}
                onChange={(event) => setDeliveryDate(event.target.value)}
                className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
              />
            </label>
          </div>
          <label className="block text-sm font-semibold text-muted">
            {t('incoming.quantityUnit')}
            <select
              value={quantityUnit}
              onChange={(event) =>
                setQuantityUnit(event.target.value as DeliveryQuantityUnit)
              }
              className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
            >
              <option value="bale">{t('incoming.balesPieces')}</option>
              <option value="piece">{t('incoming.pieces')}</option>
              <option value="bundle">{t('incoming.bundles')}</option>
            </select>
          </label>
          {/*
            Bales divide every price by the bale size later, so importing
            piece counts as bales multiplies stock. Say so where the choice is
            made, not only at the receive step.
          */}
          {quantityUnit === 'bale' && rows.length > 0 && (
            <p
              role="status"
              className="rounded-xl bg-warning-surface p-3 text-sm text-warning-text"
            >
              {t('incoming.baleWarning', { count: rows.length })}
            </p>
          )}
          <p className="text-sm text-muted">{t('incoming.currency')}</p>

          {detected && (
            <fieldset className="rounded-xl border border-line p-3">
              <legend className="px-1 font-semibold">
                {t('incoming.checkColumns')}
              </legend>
              {/* Two-up on wide screens with the label directly above its
                  select. justify-between stranded the pair at opposite ends
                  of a 1000px card, where they no longer read as one field. */}
              <div className="grid gap-3 sm:grid-cols-2">
                {mappingFields.map(({ key }) => (
                  <label key={key} className="block text-sm">
                    <span className="mb-1 block font-medium text-muted">
                      {t(`incoming.column.${key}`)}
                    </span>
                    <select
                      aria-label={t('incoming.columnAria', {
                        column: t(`incoming.column.${key}`),
                      })}
                      value={mapping[key] ?? ''}
                      onChange={(event) =>
                        setMapping((current) => ({
                          ...current,
                          [key]: event.target.value || undefined,
                        }))
                      }
                      className="min-h-12 w-full rounded-lg border border-line-strong bg-surface-muted px-2"
                    >
                      <option value="">{t('packing.notInFile')}</option>
                      {headers.map((header, index) => (
                        <option key={`${index}-${header}`} value={header}>
                          {header ||
                            t('packing.columnNumber', { number: index + 1 })}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {parsed && (
            <>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl bg-brand-100 p-3">
                  <p className="text-2xl font-bold text-brand-500">
                    {goodRows.length}
                  </p>
                  <p className="text-sm">{t('incoming.goodRows')}</p>
                </div>
                <div className="rounded-xl bg-danger-surface p-3">
                  <p className="text-2xl font-bold text-danger-text">
                    {problemRows}
                  </p>
                  <p className="text-sm">{t('incoming.problemRows')}</p>
                </div>
              </div>

              {rows.some((row) => row.sellingPrice === undefined) && (
                <div className="space-y-2 rounded-xl bg-canvas p-3">
                  {quantityUnit === 'bale' && (
                    <p className="text-sm">{t('incoming.baleNote')}</p>
                  )}
                  {quantityUnit !== 'bale' && (
                    <>
                      <label className="block text-sm font-semibold">
                        {t('incoming.markupLabel')}
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={markup}
                          onChange={(event) => setMarkup(event.target.value)}
                          placeholder={t('incoming.exampleMarkup')}
                          className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface px-3 font-normal"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={applyMarkup}
                        className="min-h-12 w-full rounded-xl border border-brand-500 font-semibold text-brand-500"
                      >
                        {t('incoming.applyMarkup')}
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
                  {/* Sticky so BP and SP stay labelled once a long delivery
                      scrolls past the first screen. */}
                  <thead className="sticky top-0 z-10 bg-brand-100 shadow-[0_1px_0_0_var(--color-line)]">
                    <tr>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.include')}
                      </th>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.codeSection')}
                      </th>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.name')}
                      </th>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.category')}
                      </th>
                      {/* The unit is a separate, quieter line so "Qty" still
                          reads on one line and the column stays narrow. */}
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        <span className="block">{t('incoming.qty')}</span>
                        <span className="block font-medium normal-case tracking-normal text-muted">
                          ({t(quantityUnitLabelKey(quantityUnit))})
                        </span>
                      </th>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.bp')}
                      </th>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.sp')}
                      </th>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.matchItem')}
                      </th>
                      <th
                        scope="col"
                        className="p-2 text-xs font-semibold uppercase tracking-wide"
                      >
                        {t('incoming.priceCheck')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const override = overrides[row.sourceRow]
                      const errors = validateDeliveryRow(
                        row,
                        {
                          name: override?.name,
                          sellingPrice: override?.sellingPrice,
                        },
                        quantityUnit,
                      )
                      const hasMatchOverride =
                        override !== undefined &&
                        Object.hasOwn(override, 'matchedItemId')
                      const match = hasMatchOverride
                        ? override.matchedItemId == null
                          ? undefined
                          : existingItems.find(
                              (item) => item.id === override.matchedItemId,
                            )
                        : suggestedMatch(row, supplierKey, existingItems)
                      const sellingPrice = Number(
                        override?.sellingPrice ?? row.sellingPrice,
                      )
                      const bpChange = match
                        ? priceChangeLabel(
                            t,
                            'BP',
                            row.buyingPrice,
                            match.buyingPrice,
                          )
                        : null
                      const spChange =
                        match && Number.isFinite(sellingPrice)
                          ? priceChangeLabel(
                              t,
                              'SP',
                              sellingPrice,
                              match.sellingPrice,
                            )
                          : null
                      return (
                        <tr
                          key={row.sourceRow}
                          className={
                            errors.length
                              ? 'bg-danger-surface text-danger-strong'
                              : row.warnings.length
                                ? 'bg-warning-surface text-warning-text'
                                : 'border-t border-line-soft'
                          }
                        >
                          <td className="p-2">
                            <input
                              type="checkbox"
                              aria-label={t('incoming.includeRow', {
                                row: row.sourceRow,
                              })}
                              checked={!override?.skipped}
                              onChange={(event) =>
                                updateRow(row.sourceRow, {
                                  skipped: !event.target.checked,
                                })
                              }
                              className="size-6"
                            />
                          </td>
                          <td className="p-2">
                            <span className="font-semibold">
                              {row.code || '—'}
                            </span>
                            {/* The parser falls back to "Uncategorised";
                                repeating it on every row is noise, so only a
                                real section is shown. */}
                            {row.section && row.section !== 'Uncategorised' && (
                              <span className="block text-xs text-muted">
                                {row.section}
                              </span>
                            )}
                          </td>
                          <td className="p-2">
                            <input
                              aria-label={t('incoming.itemNameRow', {
                                row: row.sourceRow,
                              })}
                              value={
                                override?.name ??
                                (row.hasDescription ? row.name : '')
                              }
                              placeholder={
                                row.code
                                  ? t('incoming.optionalCode', {
                                      code: row.code,
                                    })
                                  : t('incoming.itemName')
                              }
                              onChange={(event) =>
                                updateRow(row.sourceRow, {
                                  name: event.target.value,
                                })
                              }
                              className="min-h-12 w-full min-w-40 rounded-lg border border-line-strong bg-surface px-2"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              aria-label={t('incoming.categoryRow', {
                                row: row.sourceRow,
                              })}
                              value={override?.category ?? row.category}
                              onChange={(event) =>
                                updateRow(row.sourceRow, {
                                  category: event.target.value,
                                })
                              }
                              className="min-h-12 w-36 rounded-lg border border-line-strong bg-surface px-2"
                            />
                          </td>
                          <td className="whitespace-nowrap p-2 tabular-nums">
                            {row.listedQuantity}
                          </td>
                          {/* BP and SP are both money: format BP the same way
                              and give SP the same visible currency so the two
                              columns cannot be confused. */}
                          <td className="whitespace-nowrap p-2 tabular-nums">
                            {formatKes(row.buyingPrice)}
                          </td>
                          <td className="p-2">
                            {/* The header already says SP (KES), so the cell
                                carries only the figure, matching BP. */}
                            <input
                              aria-label={t('incoming.spRow', {
                                row: row.sourceRow,
                              })}
                              type="number"
                              min="0"
                              step="any"
                              value={
                                override?.sellingPrice ?? row.sellingPrice ?? ''
                              }
                              onChange={(event) =>
                                updateRow(row.sourceRow, {
                                  sellingPrice: event.target.value,
                                })
                              }
                              className="min-h-12 w-28 rounded-lg border border-line-strong bg-surface px-2 tabular-nums"
                            />
                          </td>
                          <td className="p-2">
                            <select
                              aria-label={t('incoming.matchItemRow', {
                                row: row.sourceRow,
                              })}
                              value={match?.id ?? ''}
                              onChange={(event) =>
                                updateRow(row.sourceRow, {
                                  matchedItemId: event.target.value
                                    ? Number(event.target.value)
                                    : null,
                                })
                              }
                              className="min-h-12 max-w-52 rounded-lg border border-line-strong bg-surface px-2"
                            >
                              <option value="">
                                {t('incoming.createNew')}
                              </option>
                              {existingItems.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.supplierCode ??
                                    item.code ??
                                    t('incoming.noCode')}{' '}
                                  · {item.supplierSection ?? item.category} ·{' '}
                                  {formatKes(item.buyingPrice)} BP · {item.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            {[...errors, ...row.warnings, bpChange, spChange]
                              .filter(Boolean)
                              .map((problem) =>
                                translateReceivingProblem(problem ?? '', t),
                              )
                              .join(' · ') || t('incoming.ready')}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-semibold text-muted">
                  {t('incoming.extraCosts')}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={extraCostsText}
                    onChange={(event) => setExtraCostsText(event.target.value)}
                    className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
                  />
                </label>
                <label className="text-sm font-semibold text-muted">
                  {t('incoming.fileTotal')}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={fileTotalText}
                    onChange={(event) => setFileTotalText(event.target.value)}
                    className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-semibold text-muted">
                  {t('incoming.container')}
                  <input
                    value={containerNumber}
                    onChange={(event) => setContainerNumber(event.target.value)}
                    className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
                  />
                </label>
                <label className="text-sm font-semibold text-muted">
                  {t('incoming.seal')}
                  <input
                    value={sealNumber}
                    onChange={(event) => setSealNumber(event.target.value)}
                    className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
                  />
                </label>
              </div>

              <div
                className={`rounded-xl p-3 ${
                  totalMatches === false
                    ? 'bg-danger-surface text-danger-strong'
                    : 'bg-brand-100 text-success-text'
                }`}
              >
                <p className="font-semibold">
                  {t('incoming.deliveryCost', {
                    amount: formatKes(deliveryTotal),
                  })}
                </p>
                {totalMatches === false
                  ? t('incoming.mismatch', {
                      amount: formatKes(fileTotal ?? 0),
                    })
                  : totalMatches === true
                    ? t('incoming.match')
                    : t('incoming.noTotal')}
              </div>
            </>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
            >
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={isSaving || problemRows > 0 || goodRows.length === 0}
            onClick={() => void saveDelivery(false)}
            className="min-h-14 w-full rounded-xl bg-brand-500 px-4 font-bold text-white disabled:opacity-50"
          >
            {isSaving ? t('incoming.saving') : t('incoming.save')}
          </button>
          {confirmDuplicate && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void saveDelivery(true)}
              className="min-h-12 w-full rounded-xl border border-danger-text bg-surface px-4 font-semibold text-danger-text"
            >
              {t('incoming.duplicate')}
            </button>
          )}
        </div>
      )}

      {error && !file && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
        >
          {error}
        </p>
      )}
    </section>
  )
}
