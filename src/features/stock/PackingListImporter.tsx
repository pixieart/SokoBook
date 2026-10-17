import { useMemo, useState } from 'react'
import type { BatchItemInput, PackingListColumn } from '../../db'
import { repositories } from '../../db'
import {
  packingListColumns,
  parseCsv,
  suggestColumnMapping,
  validatePackingListRows,
} from './packingListImport'
import type { PackingListPreviewRow } from './packingListImport'

interface PackingListImporterProps {
  onImported: (items: BatchItemInput[]) => Promise<void>
}

export function PackingListImporter({ onImported }: PackingListImporterProps) {
  const [headers, setHeaders] = useState<string[]>([])
  const [rows, setRows] = useState<unknown[][]>([])
  const [mapping, setMapping] = useState<
    Partial<Record<PackingListColumn, string>>
  >({})
  const [filename, setFilename] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isImporting, setIsImporting] = useState(false)

  const preview: PackingListPreviewRow[] = useMemo(
    () => validatePackingListRows(headers, rows, mapping),
    [headers, rows, mapping],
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
      } else {
        throw new Error('Choose a CSV or Excel .xlsx file.')
      }
      if (nextHeaders.length === 0 || nextRows.length === 0) {
        throw new Error('This file has no column headings or item rows.')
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
    } catch (cause) {
      setHeaders([])
      setRows([])
      setMapping({})
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not read this file. Please try a CSV or Excel file.',
      )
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
        setError('Could not remember these columns on this device.')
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
      await onImported(goodItems)
      setFilename('')
      setHeaders([])
      setRows([])
      setMapping({})
    } catch {
      setError(
        'Could not import these items. Please check the batch and retry.',
      )
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="import-heading">
      <div>
        <h2 id="import-heading" className="text-xl font-bold">
          Import a packing list
        </h2>
        <p className="mt-1 text-sm text-[#5d6e62]">
          Use a CSV or Excel file. Your column choices are remembered on this
          device.
        </p>
      </div>

      <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-[#087f4b] bg-white px-4 text-center font-semibold text-[#087f4b]">
        {filename
          ? `Choose another file · ${filename}`
          : 'Choose CSV or Excel file'}
        <input
          type="file"
          accept=".csv,.xlsx,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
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
          className="rounded-xl bg-[#fff0e6] p-3 text-sm text-[#8a3d00]"
        >
          {error}
        </p>
      )}

      {headers.length > 0 && (
        <>
          <fieldset className="space-y-3 rounded-2xl bg-white p-4">
            <legend className="font-semibold">Match your columns</legend>
            {packingListColumns.map(({ key, label, required }) => (
              <label
                key={key}
                className="flex min-h-12 items-center justify-between gap-3 text-sm"
              >
                <span className="font-medium">
                  {label}
                  {!required && (
                    <span className="ml-1 text-[#5d6e62]">(optional)</span>
                  )}
                </span>
                <select
                  aria-label={`${label} column`}
                  value={mapping[key] ?? ''}
                  onChange={(event) => updateMapping(key, event.target.value)}
                  className="min-h-12 max-w-[55%] rounded-lg border border-[#d5dfd7] bg-[#fbfcfa] px-2"
                >
                  <option value="">Not in file</option>
                  {headers.map((header, index) => (
                    <option key={`${header}-${index}`} value={header}>
                      {header || `Column ${index + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>

          <div className="flex justify-between text-sm font-semibold">
            <span className="text-[#087f4b]">{goodItems.length} good rows</span>
            <span
              className={badRows.length ? 'text-[#8a3d00]' : 'text-[#5d6e62]'}
            >
              {badRows.length} need fixing
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl bg-white">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead className="bg-[#e5f2eb]">
                <tr>
                  <th className="p-3">Row</th>
                  <th className="p-3">Name</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Qty</th>
                  <th className="p-3">BP</th>
                  <th className="p-3">SP</th>
                  <th className="p-3">Check</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={
                      row.errors.length
                        ? 'bg-[#fff0e6] text-[#713600]'
                        : 'border-t border-[#edf1ed]'
                    }
                  >
                    <td className="p-3">{row.rowNumber}</td>
                    <td className="p-3">{row.item?.name ?? '—'}</td>
                    <td className="p-3">{row.item?.category ?? '—'}</td>
                    <td className="p-3">{row.item?.quantity ?? '—'}</td>
                    <td className="p-3">{row.item?.buyingPrice ?? '—'}</td>
                    <td className="p-3">{row.item?.sellingPrice ?? '—'}</td>
                    <td className="max-w-52 p-3">
                      {row.errors.length ? row.errors.join(' ') : 'Ready'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-sm text-[#5d6e62]">
            Only good rows will be added. Rows marked in orange are skipped.
          </p>
          <button
            type="button"
            disabled={goodItems.length === 0 || isImporting}
            onClick={() => void confirmImport()}
            className="min-h-14 w-full rounded-xl bg-[#087f4b] px-4 font-bold text-white disabled:opacity-50"
          >
            {isImporting
              ? 'Importing items…'
              : `Import ${goodItems.length} good items`}
          </button>
        </>
      )}
    </section>
  )
}
