import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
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
  isChangingPrice: boolean
  paymentMethod: PaymentMethod
  customerName: string
  isEditing: boolean
  isSaving: boolean
  error: string | null
  onSearchChange: (value: string) => void
  onItemChange: (id: number) => void
  onQuantityChange: (value: string) => void
  onPriceChange: (value: string) => void
  onChangePrice: () => void
  onUseListedPrice: () => void
  onApplyDiscount: (amount: number) => void
  onPaymentChange: (method: PaymentMethod) => void
  onCustomerNameChange: (value: string) => void
  onCancelEdit: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function SellForm({
  items,
  batches,
  selectedItemId,
  availableQuantity,
  search,
  quantity,
  price,
  isChangingPrice,
  paymentMethod,
  customerName,
  isEditing,
  isSaving,
  error,
  onSearchChange,
  onItemChange,
  onQuantityChange,
  onPriceChange,
  onChangePrice,
  onUseListedPrice,
  onApplyDiscount,
  onPaymentChange,
  onCustomerNameChange,
  onCancelEdit,
  onSubmit,
}: SellFormProps) {
  const { t } = useTranslation()
  const batchNames = new Map(batches.map((batch) => [batch.id, batch.name]))
  const filteredItems = items.filter((item) =>
    `${item.code ?? ''} ${item.name} ${item.category} ${batchNames.get(item.batchId) ?? ''}`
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
          {isEditing ? t('sale.edit') : t('sale.record')}
        </h1>
        {isEditing && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="min-h-12 rounded-lg px-3 font-semibold text-brand-500"
          >
            {t('sale.editCancel')}
          </button>
        )}
      </div>

      <div>
        <label
          htmlFor="item-search"
          className="mb-2 block text-sm font-medium text-muted"
        >
          {t('sale.whatSold')}
        </label>
        <input
          id="item-search"
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={t('sale.search')}
          className="mb-2 min-h-12 w-full rounded-xl border border-line-strong bg-surface px-4 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
        />
        {filteredItems.length > 0 ? (
          <select
            aria-label={t('sale.choose')}
            value={selectedItemId ?? ''}
            onChange={(event) => onItemChange(Number(event.target.value))}
            className="min-h-16 w-full rounded-2xl border-2 border-brand-500 bg-brand-100 px-4 py-3 font-semibold outline-none focus:ring-2 focus:ring-brand-500/20"
          >
            <option value="" disabled>
              {t('sale.choose')}
            </option>
            {filteredItems.map((item) => {
              const isUnavailable =
                item.quantityRemaining === 0 && item.id !== selectedItemId
              return (
                <option key={item.id} value={item.id} disabled={isUnavailable}>
                  {item.code
                    ? item.name && item.name !== item.code
                      ? `${item.code} · ${item.name}`
                      : item.code
                    : item.name}{' '}
                  · {item.supplierSection ?? item.category} ·{' '}
                  {formatKes(item.buyingPrice)} BP ·{' '}
                  {formatKes(item.sellingPrice)} SP —{' '}
                  {isUnavailable
                    ? t('sale.soldOut')
                    : t('sale.piecesLeft', {
                        count: item.quantityRemaining,
                      })}
                </option>
              )
            })}
          </select>
        ) : (
          <p className="rounded-xl bg-surface p-4 text-sm text-muted">
            {items.length === 0 ? t('sale.noStock') : t('sale.noMatch')}
          </p>
        )}
      </div>

      {selectedItem && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-lg font-bold">
            {selectedItem.code
              ? selectedItem.name && selectedItem.name !== selectedItem.code
                ? `${selectedItem.code} · ${selectedItem.name}`
                : selectedItem.code
              : selectedItem.name}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <span>BP {formatKes(selectedItem.buyingPrice)}</span>
            <span>SP {formatKes(selectedItem.sellingPrice)}</span>
            <span>{selectedItem.quantityRemaining} pieces left</span>
          </div>
        </div>
      )}

      <div>
        <label
          htmlFor="sale-quantity"
          className="mb-2 block text-sm font-medium text-muted"
        >
          {t('sale.howMany')}
        </label>
        <div className="flex items-center justify-center gap-6">
          <button
            type="button"
            aria-label={t('sale.decrease')}
            disabled={!Number.isFinite(saleQuantity) || saleQuantity <= 1}
            onClick={() =>
              onQuantityChange(String(Math.max(1, saleQuantity - 1)))
            }
            className="size-14 rounded-full border border-line-strong bg-surface text-2xl font-medium disabled:opacity-40"
          >
            −
          </button>
          <input
            id="sale-quantity"
            aria-label={t('sale.quantity')}
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={quantity}
            onChange={(event) => onQuantityChange(event.target.value)}
            className="w-20 border-0 bg-transparent text-center text-3xl font-bold outline-none"
          />
          <button
            type="button"
            aria-label={t('sale.increase')}
            disabled={
              isSaving ||
              !selectedItem ||
              !Number.isFinite(saleQuantity) ||
              saleQuantity >= availableQuantity
            }
            onClick={() => onQuantityChange(String(saleQuantity + 1))}
            className="size-14 rounded-full border border-line-strong bg-surface text-2xl font-medium disabled:opacity-40"
          >
            +
          </button>
        </div>
        {selectedItem && (
          <p className="mt-2 text-center text-sm text-muted">
            {t('sale.left', { count: selectedItem.quantityRemaining })}
          </p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-muted">
              {t('sale.priceEach')}
            </p>
            <p className="text-xl font-bold">{formatKes(Number(price) || 0)}</p>
          </div>
          {!isChangingPrice ? (
            <button
              type="button"
              onClick={onChangePrice}
              className="min-h-12 rounded-xl border border-brand-500 px-4 font-semibold text-brand-500"
            >
              {t('sale.changePrice')}
            </button>
          ) : (
            <button
              type="button"
              onClick={onUseListedPrice}
              className="min-h-12 rounded-xl px-3 font-semibold text-brand-500"
            >
              {t('sale.useSp')}
            </button>
          )}
        </div>
        {isChangingPrice && (
          <div className="mt-3 space-y-3">
            <label htmlFor="sale-price" className="sr-only">
              {t('sale.newPrice')}
            </label>
            <input
              id="sale-price"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={price}
              onChange={(event) => onPriceChange(event.target.value)}
              className="min-h-14 w-full rounded-2xl border border-line-strong bg-surface px-4 text-xl font-bold outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
            />
            <div className="flex gap-2">
              {[50, 100, 200].map((amount) => (
                <button
                  key={amount}
                  type="button"
                  onClick={() => onApplyDiscount(amount)}
                  className="min-h-12 flex-1 rounded-xl border border-line-strong bg-surface font-semibold"
                >
                  −{formatKes(amount)}
                </button>
              ))}
            </div>
          </div>
        )}
        {selectedItem && Number(price) < selectedItem.buyingPrice && (
          <p
            role="alert"
            className="mt-2 rounded-xl bg-danger-surface p-3 text-sm font-semibold text-danger-text"
          >
            {t('sale.warningBelowBp', {
              price: formatKes(selectedItem.buyingPrice),
            })}
          </p>
        )}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-muted">
          {t('sale.paidBy')}
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {(['cash', 'mpesa', 'credit'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={paymentMethod === value}
              onClick={() => onPaymentChange(value)}
              className={`min-h-12 rounded-2xl border px-2 font-semibold ${
                paymentMethod === value
                  ? 'border-brand-500 bg-brand-500 text-white'
                  : 'border-line-strong bg-surface text-ink'
              }`}
            >
              {t(`sale.payment.${value}`)}
            </button>
          ))}
        </div>
      </fieldset>

      {paymentMethod === 'credit' && (
        <div>
          <label
            htmlFor="customer-name"
            className="mb-2 block text-sm font-medium text-muted"
          >
            {t('sale.customerLabel')}
          </label>
          <input
            id="customer-name"
            type="text"
            required
            value={customerName}
            onChange={(event) => onCustomerNameChange(event.target.value)}
            placeholder={t('sale.customer')}
            className="min-h-12 w-full rounded-xl border border-line-strong bg-surface px-4 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
          />
        </div>
      )}

      <div className="flex min-h-16 items-center justify-between rounded-2xl bg-surface px-4">
        <span className="text-sm text-muted">{t('sale.total')}</span>
        <span className="text-2xl font-bold">{formatKes(total)}</span>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-sm font-medium text-danger-text"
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
        className="min-h-14 w-full rounded-2xl bg-brand-500 px-4 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSaving
          ? t('sale.saving')
          : isEditing
            ? t('sale.changes')
            : t('sale.save')}
      </button>
    </form>
  )
}
