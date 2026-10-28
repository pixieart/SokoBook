import { liveQuery } from 'dexie'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { repositories } from '../../db'
import type {
  Expense,
  ExpenseCategory,
  OwnerWithdrawal,
  Settings,
} from '../../db'
import { formatKes } from '../../i18n/formatKes'
import { useAppPreferences } from '../../components/appPreferencesContext'
import { BackLink } from '../../components/BackLink'
import { calculateWeeklySummary, getWeekToDateRange } from './weeklySummary'
import { DailySalesChart } from './DailySalesChart'

type MoneyEditor =
  | { kind: 'expense'; record?: Expense }
  | { kind: 'withdrawal'; record?: OwnerWithdrawal }
  | null

interface MoneyData {
  sales: Awaited<ReturnType<typeof repositories.listSales>>
  items: Awaited<ReturnType<typeof repositories.listBatchItems>>
  expenses: Expense[]
  withdrawals: OwnerWithdrawal[]
  settings?: Settings
}

function dateInputValue(date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function dayLabel(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  language: string,
): string {
  return new Intl.DateTimeFormat(
    language === 'sw' ? 'sw-KE' : 'en-KE',
    options,
  ).format(date)
}

function MoneyRecordForm({
  editor,
  date,
  category,
  amount,
  note,
  isSaving,
  error,
  onDateChange,
  onCategoryChange,
  onAmountChange,
  onNoteChange,
  onCancel,
  onSubmit,
}: {
  editor: Exclude<MoneyEditor, null>
  date: string
  category: ExpenseCategory
  amount: string
  note: string
  isSaving: boolean
  error: string | null
  onDateChange: (value: string) => void
  onCategoryChange: (value: ExpenseCategory) => void
  onAmountChange: (value: string) => void
  onNoteChange: (value: string) => void
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const { t } = useTranslation()
  const isExpense = editor.kind === 'expense'
  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">
          {editor.record ? t('money.edit') : t('money.add')}{' '}
          {isExpense ? t('money.expense') : t('money.withdrawal')}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 rounded-lg px-3 font-semibold text-brand-500"
        >
          {t('money.cancel')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-semibold text-muted">
          {t('money.date')}
          <input
            type="date"
            required
            value={date}
            onChange={(event) => onDateChange(event.target.value)}
            className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-2 text-base font-normal text-ink"
          />
        </label>
        {isExpense && (
          <label className="text-sm font-semibold text-muted">
            {t('money.type')}
            <select
              value={category}
              onChange={(event) =>
                onCategoryChange(event.target.value as ExpenseCategory)
              }
              className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-2 text-base font-normal text-ink"
            >
              {(['transport', 'rent', 'wages', 'stall', 'other'] as const).map(
                (value) => (
                  <option key={value} value={value}>
                    {t(`money.${value}`)}
                  </option>
                ),
              )}
            </select>
          </label>
        )}
      </div>
      <Link
        to="/money/debts"
        className="flex min-h-12 items-center justify-center rounded-xl border border-brand-500 bg-surface px-3 font-semibold text-brand-500"
      >
        {t('debts.title')}
      </Link>
      <label className="block text-sm font-semibold text-muted">
        {t('money.amount')}
        <input
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          required
          value={amount}
          onChange={(event) => onAmountChange(event.target.value)}
          className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-lg font-bold text-ink"
        />
      </label>
      <label className="block text-sm font-semibold text-muted">
        {t('money.note')}
        <input
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
          className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
        />
      </label>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isSaving}
        className="min-h-14 w-full rounded-xl bg-brand-500 px-4 font-bold text-white disabled:opacity-50"
      >
        {isSaving ? t('money.saving') : t('money.save')}
      </button>
    </form>
  )
}

export function MoneyPage() {
  const { t, i18n } = useTranslation()
  const { language, largerText } = useAppPreferences()
  const [range] = useState(() => getWeekToDateRange())
  const [data, setData] = useState<MoneyData>({
    sales: [],
    items: [],
    expenses: [],
    withdrawals: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editor, setEditor] = useState<MoneyEditor>(null)
  const [formDate, setFormDate] = useState(dateInputValue())
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('transport')
  const [formAmount, setFormAmount] = useState('')
  const [formNote, setFormNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [weeklyPay, setWeeklyPay] = useState('')
  const [isSavingSettings, setIsSavingSettings] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const settingsInitialized = useRef(false)

  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [sales, items, expenses, withdrawals, settings] = await Promise.all(
        [
          repositories.listSales(),
          repositories.listBatchItems(undefined, { includeDeleted: true }),
          repositories.listExpenses(),
          repositories.listOwnerWithdrawals(),
          repositories.listSettings(),
        ],
      )
      return { sales, items, expenses, withdrawals, settings: settings[0] }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        if (!settingsInitialized.current) {
          setWeeklyPay(
            nextData.settings?.weeklyPayYourself === undefined
              ? ''
              : String(nextData.settings.weeklyPayYourself),
          )
          settingsInitialized.current = true
        }
        setIsLoading(false)
        setLoadError(null)
      },
      error: (cause: unknown) => {
        setLoadError(
          cause instanceof Error
            ? cause.message
            : 'Could not load money records.',
        )
        setIsLoading(false)
      },
    })
    return () => subscription.unsubscribe()
  }, [])

  const summary = calculateWeeklySummary({ range, ...data })
  const weekLabel = `${dayLabel(range.start, { day: 'numeric', month: 'short' }, i18n.language)} – ${dayLabel(range.end, { day: 'numeric', month: 'short' }, i18n.language)}`
  const payTarget = Number(weeklyPay)
  const progress =
    Number.isFinite(payTarget) && payTarget > 0
      ? Math.min(100, (summary.withdrawals / payTarget) * 100)
      : 0
  const weekExpenses = data.expenses.filter(
    (expense) =>
      expense.date >= range.start &&
      expense.date <= range.end &&
      !expense.isDeleted,
  )
  const weekWithdrawals = data.withdrawals.filter(
    (withdrawal) =>
      withdrawal.date >= range.start &&
      withdrawal.date <= range.end &&
      !withdrawal.isDeleted,
  )

  function startEditor(kind: 'expense' | 'withdrawal') {
    setEditor({ kind })
    setFormDate(dateInputValue())
    setFormCategory('transport')
    setFormAmount('')
    setFormNote('')
    setFormError(null)
  }

  function editExpense(record: Expense) {
    setEditor({ kind: 'expense', record })
    setFormDate(dateInputValue(record.date))
    setFormCategory(record.category)
    setFormAmount(String(record.amount))
    setFormNote(record.note)
    setFormError(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function editWithdrawal(record: OwnerWithdrawal) {
    setEditor({ kind: 'withdrawal', record })
    setFormDate(dateInputValue(record.date))
    setFormAmount(String(record.amount))
    setFormNote(record.note)
    setFormError(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const amount = Number(formAmount)
    if (!Number.isFinite(amount) || amount < 0) {
      setFormError(t('money.amountError'))
      return
    }
    const date = new Date(`${formDate}T12:00:00`)
    if (!formDate || !Number.isFinite(date.getTime())) {
      setFormError(t('money.dateError'))
      return
    }
    setIsSaving(true)
    setFormError(null)
    try {
      if (editor.kind === 'expense') {
        const value = {
          date,
          category: formCategory,
          amount,
          note: formNote.trim(),
        }
        if (editor.record) {
          await repositories.updateExpense(editor.record.id, value)
        } else {
          await repositories.createExpense(value)
        }
      } else {
        const value = { date, amount, note: formNote.trim() }
        if (editor.record) {
          await repositories.updateOwnerWithdrawal(editor.record.id, value)
        } else {
          await repositories.createOwnerWithdrawal(value)
        }
      }
      setEditor(null)
    } catch {
      setFormError(t('money.saveError'))
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteExpense(expense: Expense) {
    if (
      !window.confirm(
        t('money.deleteExpense', { amount: formatKes(expense.amount) }),
      )
    ) {
      return
    }
    try {
      await repositories.softDeleteExpense(expense.id)
    } catch {
      setLoadError(t('money.deleteErrorExpense'))
    }
  }

  async function deleteWithdrawal(withdrawal: OwnerWithdrawal) {
    if (
      !window.confirm(
        t('money.deleteWithdrawal', { amount: formatKes(withdrawal.amount) }),
      )
    ) {
      return
    }
    try {
      await repositories.softDeleteOwnerWithdrawal(withdrawal.id)
    } catch {
      setLoadError(t('money.deleteErrorWithdrawal'))
    }
  }

  async function saveWeeklyPay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amount = weeklyPay.trim() === '' ? undefined : Number(weeklyPay)
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) {
      setSettingsError(t('money.weeklyAmountError'))
      return
    }
    setIsSavingSettings(true)
    setSettingsError(null)
    try {
      if (data.settings) {
        await repositories.updateSettings({ weeklyPayYourself: amount })
      } else {
        await repositories.createSettings({
          language,
          largerText,
          weeklyPayYourself: amount,
        })
      }
    } catch (cause) {
      setSettingsError(
        cause instanceof Error ? cause.message : t('money.weeklySaveError'),
      )
    } finally {
      setIsSavingSettings(false)
    }
  }

  if (isLoading) return <p role="status">{t('money.loading')}</p>
  if (loadError && data.sales.length === 0 && data.expenses.length === 0) {
    return (
      <p
        role="alert"
        className="rounded-xl bg-danger-surface p-4 text-danger-text"
      >
        {loadError}
      </p>
    )
  }

  const withdrawalWarning =
    summary.withdrawals > 0 && summary.withdrawals > summary.profit

  return (
    <section className="space-y-5">
      <div>
        <BackLink to="/" />
        <h1 className="text-2xl font-bold">{t('money.title')}</h1>
        <p className="mt-1 text-sm text-muted">
          {t('money.week', { range: weekLabel })}
        </p>
      </div>

      {loadError && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {loadError}
        </p>
      )}

      {/*
        Money has two daily actions and two destinations. Keeping all four the
        same size in one grid stops "Monthly evaluation" from reading as a
        footnote to the week's figures.
      */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => startEditor('expense')}
          className="min-h-14 rounded-2xl bg-brand-500 px-3 font-bold text-white"
        >
          {t('money.addExpense')}
        </button>
        <button
          type="button"
          onClick={() => startEditor('withdrawal')}
          className="min-h-14 rounded-2xl border-2 border-brand-500 bg-surface px-3 font-bold text-brand-500"
        >
          {t('money.withdrawal')}
        </button>
        <Link
          to="/money/monthly"
          className="flex min-h-14 items-center justify-center rounded-2xl bg-surface px-3 text-center font-bold text-brand-500 ring-1 ring-line transition-colors hover:bg-brand-50"
        >
          {t('money.monthly')}
        </Link>
        <Link
          to="/money/debts"
          className="flex min-h-14 items-center justify-center rounded-2xl bg-surface px-3 text-center font-bold text-brand-500 ring-1 ring-line transition-colors hover:bg-brand-50"
        >
          {t('money.debts')}
        </Link>
      </div>

      {editor && (
        <MoneyRecordForm
          editor={editor}
          date={formDate}
          category={formCategory}
          amount={formAmount}
          note={formNote}
          isSaving={isSaving}
          error={formError}
          onDateChange={setFormDate}
          onCategoryChange={setFormCategory}
          onAmountChange={setFormAmount}
          onNoteChange={setFormNote}
          onCancel={() => setEditor(null)}
          onSubmit={saveRecord}
        />
      )}

      <section
        className="space-y-3 rounded-2xl bg-surface p-4"
        aria-labelledby="weekly-summary-heading"
      >
        <h2 id="weekly-summary-heading" className="text-xl font-bold">
          {t('money.summary')}
        </h2>
        <SummaryLine label={t('money.sales')} value={summary.totalSales} />
        <SummaryLine
          label={t('money.cashReceived')}
          value={summary.cashReceived}
        />
        <SummaryLine
          label={t('money.credit')}
          value={summary.creditSales}
          muted
        />
        {/* Cost and expense detail is noise on a week with no trade; the two
            totals below still tell the trader where they stand. */}
        {summary.totalSales > 0 || summary.expenses > 0 ? (
          <>
            <SummaryLine
              label={t('money.cogs')}
              value={summary.costOfGoodsSold}
            />
            <SummaryLine label={t('money.expenses')} value={summary.expenses} />
          </>
        ) : (
          <p className="rounded-xl bg-surface-muted p-3 text-sm text-muted">
            {t('money.noTrade')}
          </p>
        )}
        <SummaryLine label={t('money.profit')} value={summary.profit} strong />
        <SummaryLine label={t('money.withdrawn')} value={summary.withdrawals} />
        <SummaryLine
          label={t('money.left')}
          value={summary.moneyLeftInBusiness}
          strong
        />
        {withdrawalWarning && (
          <p className="rounded-xl bg-warning-surface p-3 text-sm text-warning-text">
            {t('money.warning')}
          </p>
        )}
      </section>

      <section className="space-y-3 rounded-2xl bg-surface p-4">
        <h2 className="text-xl font-bold">{t('money.daily')}</h2>
        <DailySalesChart days={summary.dailySales} language={i18n.language} />
      </section>

      <section className="space-y-3 rounded-2xl bg-surface p-4">
        <h2 className="text-xl font-bold">{t('money.pay')}</h2>
        <p className="text-sm text-muted">{t('money.payHelp')}</p>
        <form onSubmit={saveWeeklyPay} className="flex gap-2">
          <label className="flex-1">
            <span className="sr-only">{t('money.payInput')}</span>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={weeklyPay}
              onChange={(event) => setWeeklyPay(event.target.value)}
              placeholder={t('money.weeklyAmount')}
              className="min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3"
            />
          </label>
          <button
            type="submit"
            disabled={isSavingSettings}
            className="min-h-12 rounded-xl bg-brand-500 px-4 font-semibold text-white"
          >
            {isSavingSettings ? t('money.saving') : t('money.save')}
          </button>
        </form>
        {settingsError && (
          <p role="alert" className="text-sm text-danger-text">
            {settingsError}
          </p>
        )}
        {payTarget > 0 ? (
          <div>
            <div className="mb-1 flex justify-between gap-2 text-sm">
              <span>{formatKes(summary.withdrawals)} taken</span>
              <span>Goal {formatKes(payTarget)}</span>
            </div>
            <div
              role="progressbar"
              aria-label={t('money.payProgress')}
              aria-valuemin={0}
              aria-valuemax={payTarget}
              aria-valuenow={Math.min(summary.withdrawals, payTarget)}
              className="h-4 overflow-hidden rounded-full bg-line-soft"
            >
              <div
                className="h-full rounded-full bg-brand-500"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">{t('money.addWeekly')}</p>
        )}
      </section>

      <MoneyRecords
        expenses={weekExpenses}
        withdrawals={weekWithdrawals}
        language={i18n.language}
        onEditExpense={editExpense}
        onDeleteExpense={(record) => void deleteExpense(record)}
        onEditWithdrawal={editWithdrawal}
        onDeleteWithdrawal={(record) => void deleteWithdrawal(record)}
      />
    </section>
  )
}

function SummaryLine({
  label,
  value,
  strong = false,
  muted = false,
}: {
  label: string
  value: number
  strong?: boolean
  muted?: boolean
}) {
  return (
    <div
      className={`flex items-start justify-between gap-3 ${strong ? 'border-t border-line-soft pt-3 text-lg font-bold' : 'text-sm'} ${muted ? 'text-muted' : ''}`}
    >
      <span>{label}</span>
      <span className="shrink-0">{formatKes(value)}</span>
    </div>
  )
}

function MoneyRecords({
  expenses,
  withdrawals,
  language,
  onEditExpense,
  onDeleteExpense,
  onEditWithdrawal,
  onDeleteWithdrawal,
}: {
  expenses: Expense[]
  withdrawals: OwnerWithdrawal[]
  language: string
  onEditExpense: (record: Expense) => void
  onDeleteExpense: (record: Expense) => void
  onEditWithdrawal: (record: OwnerWithdrawal) => void
  onDeleteWithdrawal: (record: OwnerWithdrawal) => void
}) {
  const { t } = useTranslation()
  const records = [
    ...expenses.map((record) => ({ kind: 'expense' as const, record })),
    ...withdrawals.map((record) => ({ kind: 'withdrawal' as const, record })),
  ].sort(
    (left, right) => right.record.date.getTime() - left.record.date.getTime(),
  )

  return (
    <section className="space-y-4" aria-labelledby="money-records-heading">
      <h2 id="money-records-heading" className="text-xl font-bold">
        {t('money.records')}
      </h2>
      {records.map((entry) => {
        const { kind, record } = entry
        const title =
          kind === 'expense'
            ? t(`money.${record.category}`)
            : t('money.withdrawal')
        return (
          <article
            key={`${kind}-${record.id}`}
            className="rounded-2xl bg-surface p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{title}</p>
                <p className="mt-1 text-sm text-muted">
                  {dayLabel(
                    record.date,
                    {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    },
                    language,
                  )}
                  {record.note ? ` · ${record.note}` : ''}
                </p>
              </div>
              <p className="font-bold">{formatKes(record.amount)}</p>
            </div>
            <div className="mt-2 flex gap-2 border-t border-line-soft pt-2">
              <button
                type="button"
                onClick={() =>
                  kind === 'expense'
                    ? onEditExpense(record)
                    : onEditWithdrawal(record)
                }
                className="min-h-12 rounded-lg px-4 font-semibold text-brand-500"
              >
                {t('money.edit')}
              </button>
              <button
                type="button"
                onClick={() =>
                  kind === 'expense'
                    ? onDeleteExpense(record)
                    : onDeleteWithdrawal(record)
                }
                className="min-h-12 rounded-lg px-4 font-semibold text-danger-text"
              >
                {t('sale.deleteButton')}
              </button>
            </div>
          </article>
        )
      })}
      {expenses.length === 0 && withdrawals.length === 0 && (
        <p className="rounded-2xl bg-surface p-4 text-sm text-muted">
          {t('money.noRecords')}
        </p>
      )}
    </section>
  )
}
