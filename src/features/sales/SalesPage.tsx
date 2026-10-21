import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { repositories } from '../../db'
import type { NewSale, PaymentMethod, Sale } from '../../db'
import { formatKes } from '../../i18n/formatKes'
import { SellForm } from './SellForm'
import { TodaysSales } from './TodaysSales'
import { useSalesData } from './useSalesData'

interface SaleToast {
  saleId: number
  message: string
  previousSale?: Sale
}

function getLastSoldTime(sales: Sale[]): Map<number, number> {
  const lastSold = new Map<number, number>()
  for (const sale of sales) {
    const soldAt = sale.date.getTime()
    const current = lastSold.get(sale.itemId) ?? Number.NEGATIVE_INFINITY
    if (soldAt > current) {
      lastSold.set(sale.itemId, soldAt)
    }
  }
  return lastSold
}

function getTodaySales(sales: Sale[]): Sale[] {
  const today = new Date()
  return sales.filter((sale) => {
    const saleDate = sale.date
    return (
      saleDate.getFullYear() === today.getFullYear() &&
      saleDate.getMonth() === today.getMonth() &&
      saleDate.getDate() === today.getDate()
    )
  })
}

function getSaleChanges(sale: Sale): NewSale {
  return {
    date: sale.date,
    batchId: sale.batchId,
    itemId: sale.itemId,
    quantity: sale.quantity,
    unitPrice: sale.unitPrice,
    paymentMethod: sale.paymentMethod,
    customerName: sale.customerName,
    note: sale.note,
  }
}

function getSaleErrorMessage(
  error: unknown,
  t: (key: string) => string,
): string {
  if (
    error instanceof Error &&
    error.message === 'Sale quantity exceeds stock remaining.'
  ) {
    return t('sale.oversell')
  }
  if (error instanceof Error && error.message === 'Batch item not found.') {
    return t('sale.missingItem')
  }
  return t('sale.saveError')
}

export function SalesPage() {
  const { t } = useTranslation()
  const { batches, items, sales, isLoading, loadError } = useSalesData()
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState<string | null>(null)
  const [isChangingPrice, setIsChangingPrice] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [customerName, setCustomerName] = useState('')
  const [editingSale, setEditingSale] = useState<Sale | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [toast, setToast] = useState<SaleToast | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const toastTimer = useRef<number | null>(null)

  const mostRecentlySoldFirst = useMemo(() => {
    const lastSold = getLastSoldTime(sales)
    const batchDates = new Map(
      batches.map((batch) => [batch.id, batch.buyDate.getTime()]),
    )
    return [...items].sort((left, right) => {
      // Items with no sales are ordered by their parent batch purchase date.
      const rightSoldAt = lastSold.get(right.id) ?? Number.NEGATIVE_INFINITY
      const leftSoldAt = lastSold.get(left.id) ?? Number.NEGATIVE_INFINITY
      return (
        rightSoldAt - leftSoldAt ||
        (batchDates.get(right.batchId) ?? 0) -
          (batchDates.get(left.batchId) ?? 0)
      )
    })
  }, [batches, items, sales])

  const todaysSales = useMemo(() => getTodaySales(sales), [sales])
  const defaultItem = mostRecentlySoldFirst.find(
    (item) => item.quantityRemaining > 0,
  )
  const effectiveItemId =
    selectedItemId ??
    (search.trim() ? null : (editingSale?.itemId ?? defaultItem?.id ?? null))
  const selectedItem = items.find((item) => item.id === effectiveItemId)
  const effectivePrice =
    price ?? (selectedItem ? String(selectedItem.sellingPrice) : '')
  // Editing returns the original sale quantity before checking the replacement amount.
  const availableQuantity =
    (selectedItem?.quantityRemaining ?? 0) +
    (editingSale?.itemId === effectiveItemId ? editingSale.quantity : 0)

  useEffect(
    () => () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current)
      }
    },
    [],
  )

  function clearToast() {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current)
      toastTimer.current = null
    }
    setToast(null)
  }

  function showToast(nextToast: SaleToast) {
    clearToast()
    setToast(nextToast)
    toastTimer.current = window.setTimeout(() => {
      setToast(null)
      toastTimer.current = null
    }, 10_000)
  }

  function resetForm() {
    setEditingSale(null)
    setSelectedItemId(null)
    setSearch('')
    setQuantity('1')
    setPrice(null)
    setIsChangingPrice(false)
    setPaymentMethod('cash')
    setCustomerName('')
    setFormError(null)
  }

  function handleItemChange(id: number) {
    const item = items.find((candidate) => candidate.id === id)
    setSelectedItemId(id)
    setPrice(item ? String(item.sellingPrice) : '')
    setIsChangingPrice(false)
    setFormError(null)
  }

  function handleQuantityChange(value: string) {
    setQuantity(value)
    setFormError(null)
  }

  function handlePriceChange(value: string) {
    setPrice(value)
    setFormError(null)
  }

  function handleCustomerNameChange(value: string) {
    setCustomerName(value)
    setFormError(null)
  }

  function handleSearchChange(value: string) {
    setSearch(value)
    setSelectedItemId(null)
    setPrice(null)
    setIsChangingPrice(false)
    setFormError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedItem || isSaving) {
      return
    }

    const parsedQuantity = Number(quantity)
    const parsedPrice = Number(effectivePrice)
    if (
      !Number.isFinite(parsedQuantity) ||
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity <= 0 ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0
    ) {
      setFormError(t('sale.quantityError'))
      return
    }
    if (paymentMethod === 'credit' && !customerName.trim()) {
      setFormError(t('sale.creditName'))
      return
    }

    const saleInput: NewSale = {
      date: editingSale?.date ?? new Date(),
      batchId: selectedItem.batchId,
      itemId: selectedItem.id,
      quantity: parsedQuantity,
      unitPrice: parsedPrice,
      paymentMethod,
      customerName:
        paymentMethod === 'credit' ? customerName.trim() : undefined,
      note: editingSale?.note ?? '',
    }

    setIsSaving(true)
    setFormError(null)
    try {
      if (editingSale) {
        const previousSale = editingSale
        await repositories.updateSale(editingSale.id, saleInput)
        showToast({
          saleId: editingSale.id,
          message: 'sale.updated',
          previousSale,
        })
      } else {
        const saleId = await repositories.createSale(saleInput)
        showToast({ saleId, message: 'sale.saved' })
      }
      resetForm()
    } catch (error) {
      setFormError(getSaleErrorMessage(error, t))
    } finally {
      setIsSaving(false)
    }
  }

  function handleEdit(sale: Sale) {
    clearToast()
    setEditingSale(sale)
    setSelectedItemId(sale.itemId)
    setSearch('')
    setQuantity(String(sale.quantity))
    setPrice(String(sale.unitPrice))
    setIsChangingPrice(sale.unitPrice !== sale.listPrice)
    setPaymentMethod(sale.paymentMethod)
    setCustomerName(sale.customerName ?? '')
    setFormError(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleDelete(sale: Sale) {
    const itemName = items.find((item) => item.id === sale.itemId)?.name
    if (
      !window.confirm(
        t('sale.deleteConfirm', {
          amount: formatKes(sale.total),
          item: itemName ? t('sale.itemDelete', { name: itemName }) : '',
        }),
      )
    ) {
      return
    }

    clearToast()
    try {
      await repositories.softDeleteSale(sale.id)
      if (editingSale?.id === sale.id) {
        resetForm()
      }
    } catch {
      setFormError(t('sale.saveError'))
    }
  }

  async function handleUndo() {
    if (!toast) {
      return
    }
    const currentToast = toast
    clearToast()
    try {
      if (currentToast.previousSale) {
        // Reapply saved values so stock is reversed transactionally.
        await repositories.updateSale(
          currentToast.saleId,
          getSaleChanges(currentToast.previousSale),
        )
        setFormError(null)
      } else {
        await repositories.softDeleteSale(currentToast.saleId)
      }
    } catch {
      setFormError(t('sale.undoError'))
    }
  }

  if (isLoading) {
    return <p role="status">{t('sale.loading')}</p>
  }

  if (loadError) {
    return (
      <p
        role="alert"
        className="rounded-xl bg-danger-surface p-4 text-danger-text"
      >
        {t('sale.loadError')}
      </p>
    )
  }

  return (
    <>
      <SellForm
        items={mostRecentlySoldFirst}
        batches={batches}
        selectedItemId={effectiveItemId}
        availableQuantity={availableQuantity}
        search={search}
        quantity={quantity}
        price={effectivePrice}
        isChangingPrice={isChangingPrice}
        paymentMethod={paymentMethod}
        customerName={customerName}
        isEditing={editingSale !== null}
        isSaving={isSaving}
        error={formError}
        onSearchChange={handleSearchChange}
        onItemChange={handleItemChange}
        onQuantityChange={handleQuantityChange}
        onPriceChange={handlePriceChange}
        onChangePrice={() => setIsChangingPrice(true)}
        onUseListedPrice={() => {
          if (selectedItem) {
            setPrice(String(selectedItem.sellingPrice))
            setIsChangingPrice(false)
          }
        }}
        onApplyDiscount={(discount) => {
          if (selectedItem) {
            setPrice(String(Math.max(0, Number(effectivePrice) - discount)))
            setIsChangingPrice(true)
          }
        }}
        onPaymentChange={(method) => {
          setPaymentMethod(method)
          setFormError(null)
        }}
        onCustomerNameChange={handleCustomerNameChange}
        onCancelEdit={resetForm}
        onSubmit={handleSubmit}
      />
      {isSaving && (
        <p role="status" className="mt-2 text-center text-sm text-muted">
          Saving sale…
        </p>
      )}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-2 text-white shadow-lg"
        >
          <span>{t(toast.message)}</span>
          <button
            type="button"
            onClick={handleUndo}
            className="min-h-12 rounded-lg px-4 font-bold text-brand-200"
          >
            {t('sale.undo')}
          </button>
        </div>
      )}
      <TodaysSales
        sales={todaysSales}
        batches={batches}
        items={items}
        onEdit={handleEdit}
        onDelete={handleDelete}
      />
    </>
  )
}
