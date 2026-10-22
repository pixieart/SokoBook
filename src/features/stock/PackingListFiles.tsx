import { useTranslation } from 'react-i18next'
import type { PackingListFile } from '../../db'

interface PackingListFilesProps {
  files: PackingListFile[]
  onOpen: (file: PackingListFile) => void
  onDelete: (file: PackingListFile) => void
}

/**
 * The spreadsheets a batch's stock was imported from. Kept so a price can be
 * traced back to the supplier's own file after the fact.
 */
export function PackingListFiles({
  files,
  onOpen,
  onDelete,
}: PackingListFilesProps) {
  const { t, i18n } = useTranslation()

  if (files.length === 0) {
    return null
  }

  const dateFormat = new Intl.DateTimeFormat(
    i18n.language === 'sw' ? 'sw-KE' : 'en-KE',
    { day: 'numeric', month: 'short', year: 'numeric' },
  )
  const sizeFormat = (bytes: number) =>
    bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`

  return (
    <section className="space-y-3" aria-labelledby="packing-files-heading">
      <div>
        <h2 id="packing-files-heading" className="text-xl font-bold">
          {t('packing.sourceFiles')}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t('packing.sourceFilesHelp')}
        </p>
      </div>
      <ul className="space-y-2">
        {files.map((file) => (
          <li
            key={file.id}
            className="rounded-2xl bg-surface p-4 ring-1 ring-line"
          >
            <p className="break-all font-semibold">{file.filename}</p>
            <p className="mt-1 text-sm text-muted">
              {dateFormat.format(file.createdAt)} · {sizeFormat(file.size)} ·{' '}
              {t('packing.fileRows', { count: file.rowsImported })}
            </p>
            <div className="mt-2 flex gap-2 border-t border-line-soft pt-2">
              <button
                type="button"
                onClick={() => onOpen(file)}
                className="min-h-11 rounded-lg px-2 font-semibold text-brand-500"
              >
                {t('packing.openFile')}
              </button>
              <button
                type="button"
                onClick={() => onDelete(file)}
                className="min-h-11 rounded-lg px-2 font-semibold text-danger-text"
              >
                {t('packing.deleteFile')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
