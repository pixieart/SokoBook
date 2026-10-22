import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BatchItem, BatchItemInput } from '../../db'
import { formatKes } from '../../i18n/formatKes'

/** Code identifies the item; the description is the readable fallback. */
function itemDisplayLabel(item: BatchItem, unnamed: string): string {
  const code = item.code?.trim()
  const name = item.name?.trim()
  if (code && name && code !== name) return `${code} · ${name}`
  return code || name || unnamed
}

interface PackingListItemsProps {
  items: BatchItem[]
  onSave: (id: number, changes: BatchItemInput) => Promise<void>
  onDelete: (id: number) => Promise<void>
}

interface ItemDraft {
  name: string
  category: string
  quantity: string
  buyingPrice: string
  sellingPrice: string
  marketPrice: string
  restockLevel: string
}

function toDraft(item: BatchItem): ItemDraft {
  return {
    name: item.name,
    category: item.category,
    quantity: String(item.quantity),
    buyingPrice: String(item.buyingPrice),
    sellingPrice: String(item.sellingPrice),
    marketPrice: item.marketPrice === undefined ? '' : String(item.marketPrice),
    restockLevel:
      item.restockLevel === undefined ? '' : String(item.restockLevel),
  }
}

export function PackingListItems({
  items,
  onSave,
  onDelete,
}: PackingListItemsProps) {
  const { t } = useTranslation()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState<ItemDraft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  function updateDraft(field: keyof ItemDraft, value: string) {
    setDraft((current) => (current ? { ...current, [field]: value } : current))
    setError(null)
  }

  async function save(itemId: number) {
    if (!draft) return
    const quantity = Number(draft.quantity)
    const buyingPrice = Number(draft.buyingPrice)
    const sellingPrice = Number(draft.sellingPrice)
    const marketPrice =
      draft.marketPrice.trim() === '' ? undefined : Number(draft.marketPrice)
    const restockLevel =
      draft.restockLevel.trim() === '' ? undefined : Number(draft.restockLevel)

    if (!draft.name.trim() || !draft.category.trim()) {
      setError(t('packing.editInvalidName'))
      return
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError(t('packing.editInvalidQuantity'))
      return
    }
    if (
      !Number.isFinite(buyingPrice) ||
      buyingPrice < 0 ||
      !Number.isFinite(sellingPrice) ||
      sellingPrice < 0
    ) {
      setError(t('packing.editInvalidPrices'))
      return
    }
    if (sellingPrice < buyingPrice) {
      setError(t('packing.editBelowCost'))
      return
    }
    if (
      marketPrice !== undefined &&
      (!Number.isFinite(marketPrice) || marketPrice < 0)
    ) {
      setError(t('packing.editInvalidMarket'))
      return
    }
    if (
      restockLevel !== undefined &&
      (!Number.isFinite(restockLevel) || restockLevel < 0)
    ) {
      setError(t('packing.editInvalidRestock'))
      return
    }

    setIsSaving(true)
    setError(null)
    try {
      await onSave(itemId, {
        name: draft.name.trim(),
        category: draft.category.trim(),
        quantity,
        buyingPrice,
        sellingPrice,
        ...(marketPrice === undefined ? {} : { marketPrice }),
        restockLevel,
      })
      setEditingId(null)
      setDraft(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('packing.saveError'))
    } finally {
      setIsSaving(false)
    }
  }

  async function remove(item: BatchItem) {
    if (!window.confirm(t('packing.confirmRemove', { name: item.name }))) {
      return
    }
    setError(null)
    try {
      await onDelete(item.id)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t('packing.removeError'),
      )
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="saved-items-heading">
      <h2 id="saved-items-heading" className="text-xl font-bold">
        {t('packing.savedItems')}
      </h2>
      {items.length === 0 && (
        <p className="text-sm text-muted">{t('packing.noSaved')}</p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-3 text-danger-text"
        >
          {error}
        </p>
      )}
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-xl bg-surface p-3">
            {editingId === item.id && draft ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['name', 'column.name', 'text'],
                      ['category', 'column.category', 'text'],
                      ['quantity', 'column.quantity', 'number'],
                      ['buyingPrice', 'bpEach', 'number'],
                      ['sellingPrice', 'spEach', 'number'],
                      ['marketPrice', 'marketPrice', 'number'],
                      ['restockLevel', 'restockLevel', 'number'],
                    ] as const
                  ).map(([field, label, type]) => (
                    <label
                      key={field}
                      className={
                        field === 'name' || field === 'category'
                          ? 'col-span-2 text-sm font-medium text-muted'
                          : 'text-sm font-medium text-muted'
                      }
                    >
                      {t(`packing.${label}`)}
                      <input
                        type={type}
                        min={type === 'number' ? '0' : undefined}
                        step={type === 'number' ? 'any' : undefined}
                        value={draft[field]}
                        onChange={(event) =>
                          updateDraft(field, event.target.value)
                        }
                        className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface-muted px-3 text-base font-normal text-ink"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void save(item.id)}
                    className="min-h-12 flex-1 rounded-xl bg-brand-500 px-3 font-semibold text-white disabled:opacity-50"
                  >
                    {isSaving ? t('packing.saving') : t('packing.saveChanges')}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setEditingId(null)
                      setDraft(null)
                      setError(null)
                    }}
                    className="min-h-12 rounded-xl border border-line-strong px-3 font-semibold"
                  >
                    {t('packing.cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {itemDisplayLabel(item, t('packing.unnamedItem'))}
                  </p>
                  <p className="text-sm text-muted">
                    {item.category} · {item.quantityRemaining}/{item.quantity}{' '}
                    {t('packing.left')}
                  </p>
                  {item.marketPrice !== undefined && (
                    <p className="text-xs text-muted">
                      {t('packing.marketPrice')} {formatKes(item.marketPrice)}
                    </p>
                  )}
                </div>
                <p className="shrink-0 text-right text-sm">
                  BP {formatKes(item.buyingPrice)}
                  <br />
                  SP {formatKes(item.sellingPrice)}
                </p>
              </div>
            )}
            {editingId !== item.id && (
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(item.id)
                    setDraft(toDraft(item))
                    setError(null)
                  }}
                  className="min-h-12 rounded-lg px-3 text-sm font-semibold text-brand-500"
                >
                  {t('packing.edit')}
                </button>
                <button
                  type="button"
                  onClick={() => void remove(item)}
                  className="min-h-12 rounded-lg px-3 text-sm font-semibold text-danger-text"
                >
                  {t('packing.remove')}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
