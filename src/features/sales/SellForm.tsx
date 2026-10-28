import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { BackLink } from '../../components/BackLink'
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

  // With nothing in stock the form cannot be completed, so offer the next step
  // instead of a page of disabled controls.
  if (items.length === 0 && !isEditing) {
    return (
      <section className="space-y-5">
        <div>
          <BackLink to="/" />
          <h1 className="text-2xl font-bold">{t('sale.record')}</h1>
        </div>
        <div className="rounded-2xl bg-surface p-5 ring-1 ring-line">
          <p className="font-semibold">{t('sale.noStockTitle')}</p>
          <p className="mt-1 text-sm text-muted">{t('sale.noStockSell')}</p>
          <Link
            to="/stock"
            className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-accent-lime px-4 font-bold text-on-accent"
          >
            {t('home.viewStock')}
          </Link>
        </div>
      </section>
    )
  }

  return (
    <form className="space-y-5" onSubmit={onSubmit}>
      <BackLink to="/" />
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

      {/*
        Phone: one column, form then total.
        Desktop: the form on the left and the money summary on the right, so a
        trader at a laptop does not scroll past a form to see the total.
      */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        {/* min-w-0 stops the grid item from expanding past its track, which
          otherwise pushes the whole card wider than a phone screen. */}
        <div className="min-w-0 space-y-5">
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
                className="min-h-14 w-full rounded-2xl border-2 border-brand-500 bg-brand-100 px-4 py-3 font-semibold outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                <option value="" disabled>
                  {t('sale.choose')}
                </option>
                {filteredItems.map((item) => {
                  const isUnavailable =
                    item.quantityRemaining === 0 && item.id !== selectedItemId
                  return (
                    <option
                      key={item.id}
                      value={item.id}
                      disabled={isUnavailable}
                    >
                      {item.code
                        ? item.name && item.name !== item.code
                          ? `${item.code} · ${item.name}`
                          : item.code
                        : item.name}{' '}
                      · {item.supplierSection ?? item.category} —{' '}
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

          {/* Chosen item: prices and stock. The dropdown no longer repeats these. */}
          {selectedItem && (
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-surface p-4 ring-1 ring-line">
              <div>
                <p className="text-xs text-muted">{t('sale.bpShort')}</p>
                <p className="mt-0.5 font-semibold">
                  {formatKes(selectedItem.buyingPrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">{t('sale.spShort')}</p>
                <p className="mt-0.5 font-semibold">
                  {formatKes(selectedItem.sellingPrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">{t('sale.leftShort')}</p>
                <p className="mt-0.5 font-semibold">
                  {selectedItem.quantityRemaining}
                </p>
              </div>
            </div>
          )}

          {/* Quantity and price sit side by side so the row uses its width. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span
                id="sale-quantity-label"
                className="mb-2 block text-sm font-medium text-muted"
              >
                {t('sale.howMany')}
              </span>
              <div
                role="group"
                aria-labelledby="sale-quantity-label"
                className="flex items-center rounded-2xl bg-surface p-1 ring-1 ring-line"
              >
                <button
                  type="button"
                  aria-label={t('sale.decrease')}
                  disabled={!Number.isFinite(saleQuantity) || saleQuantity <= 1}
                  onClick={() =>
                    onQuantityChange(String(Math.max(1, saleQuantity - 1)))
                  }
                  className="size-12 shrink-0 rounded-xl text-2xl font-medium text-ink disabled:opacity-30"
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
                  className="min-w-0 flex-1 border-0 bg-transparent text-center text-2xl font-bold outline-none"
                  style={{ width: 0 }}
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
                  className="size-12 shrink-0 rounded-xl text-2xl font-medium text-ink disabled:opacity-30"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="sale-price"
                className="mb-2 block text-sm font-medium text-muted"
              >
                {t('sale.priceEach')}
              </label>
              {isChangingPrice ? (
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
              ) : (
                <div className="flex min-h-14 items-center justify-between gap-2 rounded-2xl bg-surface px-4 ring-1 ring-line">
                  <span className="whitespace-nowrap text-xl font-bold">
                    {formatKes(Number(price) || 0)}
                  </span>
                  <button
                    type="button"
                    onClick={onChangePrice}
                    className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-brand-500"
                  >
                    {t('sale.changePrice')}
                  </button>
                </div>
              )}
            </div>
          </div>

          {isChangingPrice && (
            <div className="space-y-3">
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
                <button
                  type="button"
                  onClick={onUseListedPrice}
                  className="min-h-12 flex-1 rounded-xl font-semibold text-brand-500"
                >
                  {t('sale.useSp')}
                </button>
              </div>
              {selectedItem && Number(price) < selectedItem.buyingPrice && (
                <p
                  role="alert"
                  className="rounded-xl bg-danger-surface p-3 text-sm font-semibold text-danger-text"
                >
                  {t('sale.warningBelowBp', {
                    price: formatKes(selectedItem.buyingPrice),
                  })}
                </p>
              )}
            </div>
          )}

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

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-danger-surface p-3 text-sm font-medium text-danger-text"
            >
              {error}
            </p>
          )}

          {/* On desktop the price shown in the form is repeated here, next to the
          total, so the summary column stands on its own. */}
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-6">
          <div className="space-y-2 rounded-2xl bg-surface p-4 ring-1 ring-line">
            <p className="text-sm font-medium text-muted">
              {t('sale.summaryTitle')}
            </p>
            {selectedItem ? (
              <p className="font-semibold">
                {selectedItem.code
                  ? selectedItem.name && selectedItem.name !== selectedItem.code
                    ? `${selectedItem.code} · ${selectedItem.name}`
                    : selectedItem.code
                  : selectedItem.name}
              </p>
            ) : (
              <p className="text-sm text-muted">{t('sale.choose')}</p>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-muted">{t('sale.summaryQty')}</span>
              <span className="font-semibold">
                {Number.isFinite(saleQuantity) && saleQuantity > 0
                  ? saleQuantity
                  : '—'}
                {' × '}
                {formatKes(Number(price) || 0)}
              </span>
            </div>
          </div>

          {/* The amount, placed before the confirm button on every screen size. */}
          <div className="flex min-h-16 items-center justify-between rounded-2xl bg-brand-800 px-4 text-white">
            <span className="text-sm text-white/80">{t('sale.total')}</span>
            <span className="font-display text-2xl font-bold">
              {formatKes(total)}
            </span>
          </div>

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
        </aside>
      </div>
    </form>
  )
}
