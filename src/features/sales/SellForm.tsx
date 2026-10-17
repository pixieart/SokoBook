import type { FormEvent } from 'react'
import type { Batch, BatchItem, PaymentMethod } from '../../db'
import { formatKes } from '../../i18n/formatKes'

interface SellFormProps {
  items: BatchItem[]
  batches: Batch[]
  selectedItemId: number | null
  availableQuantity: number
  search: string
  quantity: string
  price: string
  paymentMethod: PaymentMethod
  customerName: string
  isEditing: boolean
  isSaving: boolean
  error: string | null
  onSearchChange: (value: string) => void
  onItemChange: (id: number) => void
  onQuantityChange: (value: string) => void
  onPriceChange: (value: string) => void
  onPaymentChange: (method: PaymentMethod) => void
  onCustomerNameChange: (value: string) => void
  onCancelEdit: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

const paymentOptions: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'mpesa', label: 'M-Pesa' },
  { value: 'credit', label: 'Credit' },
]

export function SellForm({
  items,
  batches,
  selectedItemId,
  availableQuantity,
  search,
  quantity,
  price,
  paymentMethod,
  customerName,
  isEditing,
  isSaving,
  error,
  onSearchChange,
  onItemChange,
  onQuantityChange,
  onPriceChange,
  onPaymentChange,
  onCustomerNameChange,
  onCancelEdit,
  onSubmit,
}: SellFormProps) {
  const batchNames = new Map(batches.map((batch) => [batch.id, batch.name]))
  const filteredItems = items.filter((item) =>
    `${item.name} ${item.category} ${batchNames.get(item.batchId) ?? ''}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  )
  const selectedItem = items.find((item) => item.id === selectedItemId)
  const saleQuantity = Number(quantity)
  const unitPrice = Number(price)
  const total =
    Number.isFinite(saleQuantity) &&
    Number.isFinite(unitPrice) &&
    saleQuantity > 0 &&
    unitPrice >= 0
      ? Math.round(saleQuantity * unitPrice)
      : 0

  return (
    <form className="space-y-5" onSubmit={onSubmit}>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">
          {isEditing ? 'Edit sale' : 'Record a sale'}
        </h1>
        {isEditing && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="min-h-12 rounded-lg px-3 font-semibold text-[#087f4b]"
          >
            Cancel
          </button>
        )}
      </div>

      <div>
        <label
          htmlFor="item-search"
          className="mb-2 block text-sm font-medium text-[#5d6e62]"
        >
          What did you sell?
        </label>
        <input
          id="item-search"
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search your stock"
          className="mb-2 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-white px-4 outline-none focus:border-[#087f4b] focus:ring-2 focus:ring-[#087f4b]/20"
        />
        {filteredItems.length > 0 ? (
          <select
            aria-label="Choose an item"
            value={selectedItemId ?? ''}
            onChange={(event) => onItemChange(Number(event.target.value))}
            className="min-h-16 w-full rounded-2xl border-2 border-[#087f4b] bg-[#e5f2eb] px-4 py-3 font-semibold outline-none focus:ring-2 focus:ring-[#087f4b]/20"
          >
            <option value="" disabled>
              Choose an item
            </option>
            {filteredItems.map((item) => {
              const isUnavailable =
                item.quantityRemaining === 0 && item.id !== selectedItemId
              return (
                <option key={item.id} value={item.id} disabled={isUnavailable}>
                  {batchNames.get(item.batchId)} · {item.name} —{' '}
                  {isUnavailable
                    ? 'Sold out'
                    : `${item.quantityRemaining} left`}
                </option>
              )
            })}
          </select>
        ) : (
          <p className="rounded-xl bg-white p-4 text-sm text-[#5d6e62]">
            {items.length === 0
              ? 'No stock yet. Add a batch before recording a sale.'
              : 'No stock matches that search.'}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="sale-quantity"
          className="mb-2 block text-sm font-medium text-[#5d6e62]"
        >
          How many?
        </label>
        <div className="flex items-center justify-center gap-6">
          <button
            type="button"
            aria-label="Decrease quantity"
            disabled={!Number.isFinite(saleQuantity) || saleQuantity <= 1}
            onClick={() =>
              onQuantityChange(String(Math.max(1, saleQuantity - 1)))
            }
            className="size-14 rounded-full border border-[#d5dfd7] bg-white text-2xl font-medium disabled:opacity-40"
          >
            −
          </button>
          <input
            id="sale-quantity"
            aria-label="Quantity"
            type="number"
            min="0.01"
            step="any"
            inputMode="decimal"
            value={quantity}
            onChange={(event) => onQuantityChange(event.target.value)}
            className="w-20 border-0 bg-transparent text-center text-3xl font-bold outline-none"
          />
          <button
            type="button"
            aria-label="Increase quantity"
            disabled={
              isSaving ||
              !selectedItem ||
              !Number.isFinite(saleQuantity) ||
              saleQuantity >= availableQuantity
            }
            onClick={() => onQuantityChange(String(saleQuantity + 1))}
            className="size-14 rounded-full border border-[#d5dfd7] bg-white text-2xl font-medium disabled:opacity-40"
          >
            +
          </button>
        </div>
        {selectedItem && (
          <p className="mt-2 text-center text-sm text-[#5d6e62]">
            {selectedItem.quantityRemaining} left
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="sale-price"
          className="mb-2 block text-sm font-medium text-[#5d6e62]"
        >
          Price each (KES)
        </label>
        <input
          id="sale-price"
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          value={price}
          onChange={(event) => onPriceChange(event.target.value)}
          placeholder="Enter price"
          className="min-h-14 w-full rounded-2xl border border-transparent bg-white px-4 text-xl font-bold outline-none focus:border-[#087f4b] focus:ring-2 focus:ring-[#087f4b]/20"
        />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-[#5d6e62]">
          Paid by
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {paymentOptions.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={paymentMethod === value}
              onClick={() => onPaymentChange(value)}
              className={`min-h-12 rounded-2xl border px-2 font-semibold ${
                paymentMethod === value
                  ? 'border-[#087f4b] bg-[#087f4b] text-white'
                  : 'border-[#d5dfd7] bg-white text-[#19291f]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      {paymentMethod === 'credit' && (
        <div>
          <label
            htmlFor="customer-name"
            className="mb-2 block text-sm font-medium text-[#5d6e62]"
          >
            Customer name
          </label>
          <input
            id="customer-name"
            type="text"
            required
            value={customerName}
            onChange={(event) => onCustomerNameChange(event.target.value)}
            placeholder="Who will pay later?"
            className="min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-white px-4 outline-none focus:border-[#087f4b] focus:ring-2 focus:ring-[#087f4b]/20"
          />
        </div>
      )}

      <div className="flex min-h-16 items-center justify-between rounded-2xl bg-white px-4">
        <span className="text-sm text-[#5d6e62]">Total</span>
        <span className="text-2xl font-bold">{formatKes(total)}</span>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[#fff0e6] p-3 text-sm font-medium text-[#8a3d00]"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={
          isSaving ||
          !selectedItem ||
          !quantity ||
          !price ||
          (paymentMethod === 'credit' && !customerName.trim())
        }
        className="min-h-14 w-full rounded-2xl bg-[#087f4b] px-4 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSaving ? 'Saving…' : isEditing ? 'Save changes' : 'Save sale'}
      </button>
    </form>
  )
}
