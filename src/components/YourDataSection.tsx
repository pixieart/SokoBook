import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../db'
import { clearVaultKey } from '../db/dataVault'
import { useAppPreferences } from './appPreferencesContext'
import {
  clearAllData,
  createBackup,
  createCsvExport,
  parseBackup,
  restoreBackup,
} from '../db/backup'
import type { ParsedBackup } from '../db/backup'

function saveFile(contents: BlobPart, filename: string, mimeType: string) {
  const file = new Blob([contents], { type: mimeType })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function YourDataSection() {
  const { t, i18n } = useTranslation()
  const { dataKey, isVaultEnabled } = useAppPreferences()
  const [preview, setPreview] = useState<ParsedBackup | null>(null)
  const [backupName, setBackupName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmRestore, setConfirmRestore] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isBusy, setIsBusy] = useState(false)

  async function exportJson() {
    setError(null)
    try {
      const backup = await createBackup(db, dataKey)
      saveFile(
        JSON.stringify(backup, null, 2),
        `soko-book-backup-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json',
      )
    } catch {
      setError(t('settings.exportError'))
    }
  }

  async function exportCsv() {
    setError(null)
    try {
      const csv = await createCsvExport(db, dataKey)
      saveFile(
        csv,
        `soko-book-export-${new Date().toISOString().slice(0, 10)}.csv`,
        'text/csv;charset=utf-8',
      )
    } catch {
      setError(t('settings.exportError'))
    }
  }

  async function selectBackup(file: File | undefined) {
    setPreview(null)
    setBackupName('')
    setError(null)
    setNotice(null)
    setConfirmRestore(false)
    if (!file) return
    try {
      const nextPreview = await parseBackup(await file.text())
      setPreview(nextPreview)
      setBackupName(file.name)
    } catch {
      setError(t('settings.invalidBackup'))
    }
  }

  async function restore() {
    if (!preview || !confirmRestore || isBusy) return
    setIsBusy(true)
    setError(null)
    try {
      await restoreBackup(db, preview, dataKey)
      setNotice(t('settings.restoreSuccess'))
      setPreview(null)
      setBackupName('')
      setConfirmRestore(false)
    } catch {
      setError(t('settings.restoreFailed'))
    } finally {
      setIsBusy(false)
    }
  }

  async function deleteEverything() {
    if (!confirmDelete || isBusy) return
    setIsBusy(true)
    setError(null)
    setNotice(null)
    try {
      await clearAllData(db)
      await clearVaultKey()
      window.location.reload()
    } catch {
      setError(t('settings.deleteFailed'))
      setIsBusy(false)
    }
  }

  const tableNames: Record<string, string> = {
    batches: t('settings.tables.batches'),
    batchItems: t('settings.tables.batchItems'),
    sales: t('settings.tables.sales'),
    expenses: t('settings.tables.expenses'),
    ownerWithdrawals: t('settings.tables.ownerWithdrawals'),
    settings: t('settings.tables.settings'),
    packingListPhotos: t('settings.tables.photos'),
    packingListFiles: t('settings.tables.files'),
    packingListMappings: t('settings.tables.mappings'),
    incomingDeliveries: t('settings.tables.deliveries'),
    incomingDeliveryItems: t('settings.tables.deliveryItems'),
    supplierImportPreferences: t('settings.tables.suppliers'),
    restockOrders: t('settings.tables.restock'),
    debtPayments: t('settings.tables.debtPayments'),
    stock: t('settings.tables.legacy'),
    money: t('settings.tables.legacy'),
  }
  const totalRecords = preview
    ? Object.values(preview.counts).reduce((total, count) => total + count, 0)
    : 0

  return (
    <section className="space-y-4 rounded-2xl bg-surface p-4">
      <div className="space-y-2">
        <h2 className="text-lg font-bold">{t('settings.yourData')}</h2>
        <p className="text-sm text-muted">{t('settings.privacyText')}</p>
        <p className="text-sm text-muted">{t('settings.pinBackupNote')}</p>
        {isVaultEnabled && (
          <p className="text-sm text-muted">
            {t('settings.backupUnencrypted')}
          </p>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-brand-100 p-3 text-sm text-brand-500"
        >
          {notice}
        </p>
      )}

      <p className="text-sm text-muted">{t('settings.exportHelp')}</p>
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void exportJson()}
        className="min-h-12 w-full rounded-xl bg-brand-500 px-4 font-semibold text-white disabled:opacity-50"
      >
        {t('settings.exportJson')}
      </button>
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void exportCsv()}
        className="min-h-12 w-full rounded-xl border border-brand-500 px-4 font-semibold text-brand-500 disabled:opacity-50"
      >
        {t('settings.exportCsv')}
      </button>

      <div className="space-y-3 border-t border-line-soft pt-4">
        <h3 className="font-bold">{t('settings.restoreTitle')}</h3>
        <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-brand-500 px-4 text-center font-semibold text-brand-500">
          {t('settings.chooseBackup')}
          <input
            type="file"
            accept=".json,application/json"
            disabled={isBusy}
            onChange={(event) => {
              void selectBackup(event.target.files?.[0])
              event.target.value = ''
            }}
            className="sr-only"
          />
        </label>
        {preview && (
          <div className="space-y-3 rounded-xl bg-canvas p-3">
            <h4 className="font-semibold">{t('settings.backupPreview')}</h4>
            <p className="text-sm">{backupName}</p>
            <p className="text-sm text-muted">
              {t('settings.backupCreated', {
                date: new Intl.DateTimeFormat(
                  i18n.language === 'sw' ? 'sw-KE' : 'en-KE',
                  { dateStyle: 'medium', timeStyle: 'short' },
                ).format(preview.createdAt),
              })}
            </p>
            <p className="font-semibold">
              {t('settings.backupRecords', { count: totalRecords })}
            </p>
            <ul className="space-y-1 text-sm text-muted">
              {Object.entries(preview.counts)
                .filter(([, count]) => count > 0)
                .map(([name, count]) => (
                  <li key={name}>
                    {tableNames[name] ?? name}: {count}
                  </li>
                ))}
            </ul>
            <p className="text-sm text-danger-text">
              {t('settings.replaceWarning')}
            </p>
            {!confirmRestore ? (
              <button
                type="button"
                onClick={() => setConfirmRestore(true)}
                className="min-h-12 w-full rounded-xl border border-danger-text px-4 font-semibold text-danger-text"
              >
                {t('settings.reviewRestore')}
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void restore()}
                className="min-h-12 w-full rounded-xl bg-danger-text px-4 font-semibold text-white disabled:opacity-50"
              >
                {isBusy
                  ? t('settings.restoring')
                  : t('settings.confirmRestore')}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-line-soft pt-4">
        <h3 className="font-bold text-danger-text">
          {t('settings.deleteTitle')}
        </h3>
        <p className="text-sm text-muted">{t('settings.deleteHelp')}</p>
        {!confirmDelete ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmDelete(true)}
            className="min-h-12 w-full rounded-xl border border-danger-text px-4 font-semibold text-danger-text"
          >
            {t('settings.reviewDelete')}
          </button>
        ) : (
          <div className="space-y-2">
            <p
              role="alert"
              className="rounded-xl bg-danger-surface p-3 text-sm text-danger-text"
            >
              {t('settings.deleteHelp')}
            </p>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void deleteEverything()}
              className="min-h-12 w-full rounded-xl bg-danger-text px-4 font-semibold text-white disabled:opacity-50"
            >
              {isBusy ? t('settings.deleting') : t('settings.confirmDelete')}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setConfirmDelete(false)}
              className="min-h-12 w-full rounded-xl border border-line-strong px-4 font-semibold"
            >
              {t('settings.cancel')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
