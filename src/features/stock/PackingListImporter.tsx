import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BatchItemInput, PackingListColumn } from '../../db'
import { repositories } from '../../db'
import { DUPLICATE_CODE_ERROR } from '../../db/repositories'
import {
  packingListColumns,
  parseCsv,
  suggestColumnMapping,
  validatePackingListRows,
} from './packingListImport'
import type { PackingListPreviewRow } from './packingListImport'

const validationKeys: Record<string, string> = {
  'Add an item code or name.': 'packing.validation.missingName',
  'Add a category.': 'packing.validation.missingCategory',
  'This item code appears twice in the file.':
    'packing.validation.duplicateCode',
  'Add both BP and SP.': 'packing.validation.missingPrices',
  'BP and SP must be numbers.': 'packing.validation.priceNumbers',
  'Quantity must be a number above zero.': 'packing.validation.quantity',
  'Market price must be a number.': 'packing.validation.marketNumber',
  'BP and SP cannot be below zero.': 'packing.validation.negativePrice',
  'Market price cannot be below zero.': 'packing.validation.negativeMarket',
  'SP is below BP.': 'packing.validation.spBelowBp',
}

interface PackingListImporterProps {
  onImported: (
    items: BatchItemInput[],
    sourceFile?: { file: File; rowsImported: number },
  ) => Promise<void>
}

export function PackingListImporter({ onImported }: PackingListImporterProps) {
  const { t } = useTranslation()
  const [headers, setHeaders] = useState<string[]>([])
  const [rows, setRows] = useState<unknown[][]>([])
  const [mapping, setMapping] = useState<
    Partial<Record<PackingListColumn, string>>
  >({})
  const [filename, setFilename] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [pricesArePerBale, setPricesArePerBale] = useState(false)
  const [sourceFile, setSourceFile] = useState<File | null>(null)

  const preview: PackingListPreviewRow[] = useMemo(
    () => validatePackingListRows(headers, rows, mapping, pricesArePerBale),
    [headers, rows, mapping, pricesArePerBale],
  )
  const goodItems = preview.flatMap((row) => (row.item ? [row.item] : []))
  const badRows = preview.filter((row) => row.errors.length > 0)

  async function handleFile(file: File | undefined) {
    if (!file) {
      return
    }
    setError(null)
    setFilename(file.name)
    try {
      let nextHeaders: string[]
      let nextRows: unknown[][]
      if (file.name.toLocaleLowerCase().endsWith('.csv')) {
        const parsed = parseCsv(await file.text())
        nextHeaders = parsed.headers
        nextRows = parsed.rows
      } else if (/\.(xlsx|xlsm)$/i.test(file.name)) {
        const { default: readXlsxFile } =
          await import('read-excel-file/browser')
        const [sheet] = await readXlsxFile(file)
        const [headerRow = [], ...dataRows] = sheet?.data ?? []
        nextHeaders = headerRow.map((value) => String(value ?? '').trim())
        nextRows = dataRows
      } else if (/\.xls$/i.test(file.name)) {
        // read-excel-file cannot open the old binary .xls format, so give a
        // plain step-by-step instruction instead of a library error.
        throw new Error(t('packing.oldExcel'))
      } else {
        throw new Error(t('packing.chooseFile'))
      }
      if (nextHeaders.length === 0 || nextRows.length === 0) {
        throw new Error(t('packing.noRows'))
      }
      const suggestedMapping = suggestColumnMapping(nextHeaders)
      const remembered = await repositories.getPackingListMapping()
      const validRemembered = Object.fromEntries(
        Object.entries(remembered).filter(
          ([, header]) => header && nextHeaders.includes(header),
        ),
      ) as Partial<Record<PackingListColumn, string>>
      setHeaders(nextHeaders)
      setRows(nextRows)
      setMapping({ ...suggestedMapping, ...validRemembered })
      setSourceFile(file)
    } catch (cause) {
      setHeaders([])
      setRows([])
      setMapping({})
      setSourceFile(null)
      setError(cause instanceof Error ? cause.message : t('packing.readError'))
    }
  }

  function updateMapping(key: PackingListColumn, header: string) {
    setMapping((current) => {
      const next = { ...current }
      if (header) {
        next[key] = header
      } else {
        delete next[key]
      }
      void repositories.savePackingListMapping(next).catch(() => {
        setError(t('packing.mappingError'))
      })
      return next
    })
    setError(null)
  }

  async function confirmImport() {
    if (goodItems.length === 0 || isImporting) {
      return
    }
    setIsImporting(true)
    setError(null)
    try {
      await repositories.savePackingListMapping(mapping)
      await onImported(
        goodItems,
        sourceFile
          ? { file: sourceFile, rowsImported: goodItems.length }
          : undefined,
      )
      setFilename('')
      setHeaders([])
      setRows([])
      setMapping({})
      setSourceFile(null)
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message === DUPLICATE_CODE_ERROR
          ? t('packing.duplicateCodeBlocked')
          : t('packing.importError'),
      )
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="import-heading">
      <div>
        <h2 id="import-heading" className="text-xl font-bold">
          {t('packing.import')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('packing.importHelp')}</p>
      </div>

      <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-brand-500 bg-surface px-4 text-center font-semibold text-brand-500">
        {filename
          ? t('packing.chooseAnother', { filename })
          : t('packing.chooseFile')}
        <input
          type="file"
          accept=".csv,.xlsx,.xlsm,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          onChange={(event) => {
            void handleFile(event.target.files?.[0])
            event.target.value = ''
          }}
          className="sr-only"
        />
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
        >
          {error}
        </p>
      )}

      {headers.length > 0 && (
        <>
          <label className="flex min-h-16 items-start gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
            <input
              type="checkbox"
              checked={pricesArePerBale}
              onChange={(event) => setPricesArePerBale(event.target.checked)}
              className="mt-0.5 size-6 shrink-0 accent-brand-500"
            />
            <span>
              <span className="block font-semibold">
                {t('packing.perBalePrices')}
              </span>
              <span className="mt-0.5 block text-sm text-muted">
                {t('packing.perBaleHelp')}
              </span>
            </span>
          </label>
          <fieldset className="space-y-3 rounded-2xl bg-surface p-4">
            <legend className="font-semibold">
              {t('packing.matchColumns')}
            </legend>
            {packingListColumns.map(({ key, required }) => (
              <label
                key={key}
                className="flex min-h-12 items-center justify-between gap-3 text-sm"
              >
                <span className="font-medium">
                  {t(`packing.column.${key}`)}
                  {!required && (
                    <span className="ml-1 text-muted">
                      {t('packing.optional')}
                    </span>
                  )}
                </span>
                <select
                  aria-label={t('packing.columnAria', {
                    column: t(`packing.column.${key}`),
                  })}
                  value={mapping[key] ?? ''}
                  onChange={(event) => updateMapping(key, event.target.value)}
                  className="min-h-12 max-w-[55%] rounded-lg border border-line-strong bg-surface-muted px-2"
                >
                  <option value="">{t('packing.notInFile')}</option>
                  {headers.map((header, index) => (
                    <option key={`${header}-${index}`} value={header}>
                      {header ||
                        t('packing.columnNumber', { number: index + 1 })}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>

          <div className="flex justify-between text-sm font-semibold">
            <span className="text-brand-500">
              {t('packing.goodRows', { count: goodItems.length })}
            </span>
            <span
              className={badRows.length ? 'text-danger-text' : 'text-muted'}
            >
              {t('packing.needsFix', { count: badRows.length })}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl bg-surface">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead className="bg-brand-100">
                <tr>
                  <th className="p-3">{t('packing.row')}</th>
                  <th className="p-3">{t('packing.column.name')}</th>
                  <th className="p-3">{t('packing.column.category')}</th>
                  <th className="p-3">{t('packing.column.quantity')}</th>
                  <th className="p-3">{t('packing.column.buyingPrice')}</th>
                  <th className="p-3">{t('packing.column.sellingPrice')}</th>
                  <th className="p-3">{t('packing.check')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={
                      row.errors.length
                        ? 'bg-danger-surface text-danger-strong'
                        : 'border-t border-line-soft'
                    }
                  >
                    <td className="p-3">{row.rowNumber}</td>
                    <td className="p-3">{row.item?.name ?? '—'}</td>
                    <td className="p-3">{row.item?.category ?? '—'}</td>
                    <td className="p-3">{row.item?.quantity ?? '—'}</td>
                    <td className="p-3">{row.item?.buyingPrice ?? '—'}</td>
                    <td className="p-3">{row.item?.sellingPrice ?? '—'}</td>
                    <td className="max-w-52 p-3">
                      {row.errors.length
                        ? row.errors
                            .map((error) =>
                              validationKeys[error]
                                ? t(validationKeys[error])
                                : error,
                            )
                            .join(' ')
                        : t('packing.ready')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-sm text-muted">{t('packing.importOnlyGood')}</p>
          <button
            type="button"
            disabled={goodItems.length === 0 || isImporting}
            onClick={() => void confirmImport()}
            className="min-h-14 w-full rounded-xl bg-brand-500 px-4 font-bold text-white disabled:opacity-50"
          >
            {isImporting
              ? t('packing.importing')
              : t('packing.importItems', { count: goodItems.length })}
          </button>
        </>
      )}
    </section>
  )
}
