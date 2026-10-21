import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { repositories } from '../../db'
import type { DebtPayment, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'
import { calculateDebts } from './debts'

interface DebtRecords {
  sales: Sale[]
  payments: DebtPayment[]
}

function dateLabel(date: Date, language: string): string {
  return new Intl.DateTimeFormat(language === 'sw' ? 'sw-KE' : 'en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function DebtsPage() {
  const { t, i18n } = useTranslation()
  const [records, setRecords] = useState<DebtRecords>({
    sales: [],
    payments: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [amountDrafts, setAmountDrafts] = useState<Record<number, string>>({})
  const [editingPayment, setEditingPayment] = useState<number | null>(null)
  const [editAmount, setEditAmount] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [sales, payments] = await Promise.all([
        repositories.listSales(),
        repositories.listDebtPayments(),
      ])
      return { sales, payments }
    }).subscribe({
      next: (next) => {
        setRecords(next)
        setIsLoading(false)
        setError(null)
      },
      error: () => {
        setError(t('debts.loadError'))
        setIsLoading(false)
      },
    })
    return () => subscription.unsubscribe()
  }, [t])

  const summary = calculateDebts(records.sales, records.payments)

  async function recordPayment(saleId: number, balance: number) {
    const amountText = amountDrafts[saleId] ?? String(balance)
    const amount = Number(amountText)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('debts.invalidAmount'))
      return
    }
    setIsSaving(true)
    setError(null)
    setNotice(null)
    try {
      await repositories.createDebtPayment({
        saleId,
        date: new Date(),
        amount,
        note: '',
      })
      setAmountDrafts((current) => {
        const next = { ...current }
        delete next[saleId]
        return next
      })
      setNotice(t('debts.saved'))
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      setError(
        message.includes('amount still owed')
          ? t('debts.tooMuch')
          : message.includes('more than zero')
            ? t('debts.invalidAmount')
            : t('debts.paymentError'),
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function savePayment(payment: DebtPayment) {
    const amount = Number(editAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('debts.invalidAmount'))
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await repositories.updateDebtPayment(payment.id, { amount })
      setEditingPayment(null)
      setNotice(t('debts.saved'))
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      setError(
        message.includes('amount still owed')
          ? t('debts.tooMuch')
          : t('debts.paymentError'),
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function removePayment(payment: DebtPayment) {
    if (
      !window.confirm(
        t('debts.confirmRemove', { amount: formatKes(payment.amount) }),
      )
    ) {
      return
    }
    setError(null)
    try {
      await repositories.softDeleteDebtPayment(payment.id)
      setNotice(t('debts.removed'))
      if (editingPayment === payment.id) setEditingPayment(null)
    } catch {
      setError(t('debts.removeError'))
    }
  }

  if (isLoading) return <p role="status">{t('app.loading')}</p>
  if (error && records.sales.length === 0) {
    return (
      <p
        role="alert"
        className="rounded-xl bg-danger-surface p-4 text-danger-text"
      >
        {error}
      </p>
    )
  }

  return (
    <section className="space-y-5">
      <div>
        <Link
          to="/money"
          className="mb-3 inline-flex min-h-12 items-center font-semibold text-brand-500"
        >
          {t('debts.back')}
        </Link>
        <h1 className="text-2xl font-bold">{t('debts.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('debts.help')}</p>
      </div>

      <section className="rounded-2xl bg-brand-100 p-4">
        <p className="text-sm text-muted">{t('debts.totalOwed')}</p>
        <p className="mt-1 text-3xl font-bold text-brand-500">
          {formatKes(summary.totalOwed)}
        </p>
      </section>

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

      {summary.customers.length === 0 ? (
        <p className="rounded-2xl bg-surface p-4 text-sm text-muted">
          {t('debts.none')}
        </p>
      ) : (
        <div className="space-y-4">
          {summary.customers.map((customer, index) => (
            <section
              key={`${customer.customerName || 'unknown'}-${index}`}
              className="space-y-3 rounded-2xl bg-surface p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold">
                  {customer.customerName || t('debts.unknownCustomer')}
                </h2>
                <p className="text-right font-bold text-danger-text">
                  {formatKes(customer.totalOwed)}
                </p>
              </div>
              {customer.sales.map(({ sale, paid, balance, payments }) => (
                <article
                  key={sale.id}
                  className="space-y-3 border-t border-line-soft pt-3"
                >
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-muted">
                      {t('debts.sale')} · {dateLabel(sale.date, i18n.language)}
                    </span>
                    {balance === 0 && (
                      <span className="font-semibold text-brand-500">
                        {t('debts.fullyPaid')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <Amount label={t('debts.saleTotal')} value={sale.total} />
                    <Amount label={t('debts.paid')} value={paid} />
                    <Amount label={t('debts.owed')} value={balance} />
                  </div>

                  {balance > 0 && (
                    <div className="space-y-2 rounded-xl bg-canvas p-3">
                      <label className="block text-sm font-semibold">
                        {t('debts.paymentAmount')}
                        <input
                          type="number"
                          min="1"
                          max={balance}
                          step="1"
                          inputMode="numeric"
                          value={amountDrafts[sale.id] ?? String(balance)}
                          onChange={(event) =>
                            setAmountDrafts((current) => ({
                              ...current,
                              [sale.id]: event.target.value,
                            }))
                          }
                          className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface px-3 text-lg"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          setAmountDrafts((current) => ({
                            ...current,
                            [sale.id]: String(balance),
                          }))
                        }
                        className="min-h-12 w-full rounded-xl border border-brand-500 px-3 font-semibold text-brand-500"
                      >
                        {t('debts.useFull')}
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void recordPayment(sale.id, balance)}
                        className="min-h-12 w-full rounded-xl bg-brand-500 px-3 font-semibold text-white disabled:opacity-50"
                      >
                        {isSaving
                          ? t('debts.recording')
                          : t('debts.recordPayment')}
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">
                      {t('debts.payments')}
                    </h3>
                    {payments.length === 0 ? (
                      <p className="text-sm text-muted">
                        {t('debts.noPayments')}
                      </p>
                    ) : (
                      payments.map((payment) => (
                        <div
                          key={payment.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas p-3"
                        >
                          {editingPayment === payment.id ? (
                            <>
                              <label className="min-w-32 flex-1 text-sm font-medium">
                                {t('debts.paymentAmount')}
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={editAmount}
                                  onChange={(event) =>
                                    setEditAmount(event.target.value)
                                  }
                                  className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface px-3"
                                />
                              </label>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => void savePayment(payment)}
                                className="min-h-12 rounded-lg bg-brand-500 px-3 font-semibold text-white"
                              >
                                {t('debts.savePayment')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPayment(null)}
                                className="min-h-12 rounded-lg px-3 font-semibold"
                              >
                                {t('debts.cancel')}
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="text-sm text-muted">
                                {dateLabel(payment.date, i18n.language)}
                              </span>
                              <span className="font-semibold">
                                {formatKes(payment.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPayment(payment.id)
                                  setEditAmount(String(payment.amount))
                                }}
                                className="min-h-12 rounded-lg px-3 font-semibold text-brand-500"
                              >
                                {t('debts.editPayment')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void removePayment(payment)}
                                className="min-h-12 rounded-lg px-3 font-semibold text-danger-text"
                              >
                                {t('debts.removePayment')}
                              </button>
                            </>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
      )}
    </section>
  )
}

function Amount({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-muted">{label}</p>
      <p className="font-semibold">{formatKes(value)}</p>
    </div>
  )
}
