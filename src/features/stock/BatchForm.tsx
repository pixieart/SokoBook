import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { BatchUnit } from '../../db'

export interface NewBatchDetails {
  name: string
  buyDate: Date
  unit: BatchUnit
  quantity: number
  buyingPrice: number
  sellingPrice: number
}

interface BatchFormProps {
  isSaving: boolean
  onCancel: () => void
  onSave: (batch: NewBatchDetails) => Promise<void>
}

function todayInputValue(): string {
  const today = new Date()
  const localDate = new Date(
    today.getTime() - today.getTimezoneOffset() * 60_000,
  )
  return localDate.toISOString().slice(0, 10)
}

export function BatchForm({ isSaving, onCancel, onSave }: BatchFormProps) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [buyDate, setBuyDate] = useState(todayInputValue)
  const [unit, setUnit] = useState<BatchUnit>('bale')
  const [quantity, setQuantity] = useState(1)
  const [buyingPrice, setBuyingPrice] = useState('')
  const [sellingPrice, setSellingPrice] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const buying = Number(buyingPrice)
    const selling = Number(sellingPrice)
    if (!name.trim()) {
      setError(t('batch.nameError'))
      return
    }
    if (!buyDate || Number.isNaN(new Date(`${buyDate}T00:00:00`).getTime())) {
      setError(t('batch.dateError'))
      return
    }
    if (!Number.isFinite(buying) || buying < 0) {
      setError(t('batch.bpError'))
      return
    }
    if (!Number.isFinite(selling) || selling < 0) {
      setError(t('batch.spError'))
      return
    }
    if (selling < buying) {
      setError(t('batch.priceOrderError'))
      return
    }
    setError(null)
    await onSave({
      name: name.trim(),
      buyDate: new Date(`${buyDate}T00:00:00`),
      unit,
      quantity,
      buyingPrice: buying,
      sellingPrice: selling,
    })
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-4 rounded-2xl bg-white p-4"
      aria-labelledby="add-batch-heading"
    >
      <div>
        <h2 id="add-batch-heading" className="text-xl font-bold">
          {t('batch.addTitle')}
        </h2>
        <p className="mt-1 text-sm text-[#5d6e62]">{t('batch.later')}</p>
      </div>

      <label className="block text-sm font-semibold text-[#5d6e62]">
        {t('batch.name')}
        <input
          autoFocus
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('batch.nameExample')}
          className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
        />
      </label>

      <label className="block text-sm font-semibold text-[#5d6e62]">
        {t('batch.boughtOn')}
        <input
          required
          type="date"
          value={buyDate}
          onChange={(event) => setBuyDate(event.target.value)}
          className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-semibold text-[#5d6e62]">
          {t('batch.unit')}
          <select
            value={unit}
            onChange={(event) => setUnit(event.target.value as BatchUnit)}
            className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
          >
            <option value="bale">{t('batch.bale')}</option>
            <option value="piece">{t('batch.piece')}</option>
            <option value="bundle">{t('batch.bundle')}</option>
          </select>
        </label>
        <div className="text-sm font-semibold text-[#5d6e62]">
          {t('batch.quantity')}
          <div className="mt-1 flex min-h-12 items-center justify-between rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-2">
            <button
              type="button"
              aria-label={t('batch.decrease')}
              disabled={quantity <= 1}
              onClick={() => setQuantity((current) => Math.max(1, current - 1))}
              className="size-10 rounded-full text-2xl font-medium disabled:opacity-40"
            >
              −
            </button>
            <span aria-live="polite" className="font-bold text-[#19291f]">
              {quantity}
            </span>
            <button
              type="button"
              aria-label={t('batch.increase')}
              onClick={() => setQuantity((current) => current + 1)}
              className="size-10 rounded-full text-2xl font-medium"
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-semibold text-[#5d6e62]">
          {t('batch.bpEach')}
          <input
            required
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={buyingPrice}
            onChange={(event) => setBuyingPrice(event.target.value)}
            className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
          />
        </label>
        <label className="block text-sm font-semibold text-[#5d6e62]">
          {t('batch.spEach')}
          <input
            required
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={sellingPrice}
            onChange={(event) => setSellingPrice(event.target.value)}
            className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
          />
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[#fff0e6] p-3 text-sm text-[#8a3d00]"
        >
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          className="min-h-12 flex-1 rounded-xl border border-[#d5dfd7] px-4 font-semibold"
        >
          {t('batch.cancel')}
        </button>
        <button
          type="submit"
          disabled={isSaving}
          className="min-h-12 flex-1 rounded-xl bg-[#087f4b] px-4 font-bold text-white disabled:opacity-50"
        >
          {isSaving ? t('batch.saving') : t('batch.saveBatch')}
        </button>
      </div>
    </form>
  )
}
