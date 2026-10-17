import { useState } from 'react'
import type { BatchItem, BatchItemInput } from '../../db'
import { formatKes } from '../../i18n/formatKes'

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
      setError('Enter an item name and category.')
      return
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError('Quantity must be above zero.')
      return
    }
    if (
      !Number.isFinite(buyingPrice) ||
      buyingPrice < 0 ||
      !Number.isFinite(sellingPrice) ||
      sellingPrice < 0
    ) {
      setError('Enter a valid BP and SP.')
      return
    }
    if (sellingPrice < buyingPrice) {
      setError('SP cannot be below BP.')
      return
    }
    if (
      marketPrice !== undefined &&
      (!Number.isFinite(marketPrice) || marketPrice < 0)
    ) {
      setError('Enter a valid market price.')
      return
    }
    if (
      restockLevel !== undefined &&
      (!Number.isFinite(restockLevel) || restockLevel < 0)
    ) {
      setError('Enter a valid restock level.')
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
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not save this item. Please try again.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function remove(item: BatchItem) {
    if (
      !window.confirm(
        `Remove ${item.name} from this packing list? The item will be kept in deleted records.`,
      )
    ) {
      return
    }
    setError(null)
    try {
      await onDelete(item.id)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not remove this item. Please try again.',
      )
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="saved-items-heading">
      <h2 id="saved-items-heading" className="text-xl font-bold">
        Items in this batch
      </h2>
      {error && (
        <p role="alert" className="rounded-xl bg-[#fff0e6] p-3 text-[#8a3d00]">
          {error}
        </p>
      )}
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-xl bg-white p-3">
            {editingId === item.id && draft ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['name', 'Item name', 'text'],
                      ['category', 'Category', 'text'],
                      ['quantity', 'Quantity', 'number'],
                      ['buyingPrice', 'BP each (KES)', 'number'],
                      ['sellingPrice', 'SP each (KES)', 'number'],
                      ['marketPrice', 'Market price', 'number'],
                      ['restockLevel', 'Low stock alert at', 'number'],
                    ] as const
                  ).map(([field, label, type]) => (
                    <label
                      key={field}
                      className={
                        field === 'name' || field === 'category'
                          ? 'col-span-2 text-sm font-medium text-[#5d6e62]'
                          : 'text-sm font-medium text-[#5d6e62]'
                      }
                    >
                      {label}
                      <input
                        type={type}
                        min={type === 'number' ? '0' : undefined}
                        step={type === 'number' ? 'any' : undefined}
                        value={draft[field]}
                        onChange={(event) =>
                          updateDraft(field, event.target.value)
                        }
                        className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f]"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void save(item.id)}
                    className="min-h-12 flex-1 rounded-xl bg-[#087f4b] px-3 font-semibold text-white disabled:opacity-50"
                  >
                    {isSaving ? 'Saving…' : 'Save changes'}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setEditingId(null)
                      setDraft(null)
                      setError(null)
                    }}
                    className="min-h-12 rounded-xl border border-[#d5dfd7] px-3 font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{item.name}</p>
                  <p className="text-sm text-[#5d6e62]">
                    {item.category} · {item.quantityRemaining}/{item.quantity}{' '}
                    left
                  </p>
                  {item.marketPrice !== undefined && (
                    <p className="text-xs text-[#5d6e62]">
                      Market price {formatKes(item.marketPrice)}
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
                  className="min-h-12 rounded-lg px-3 text-sm font-semibold text-[#087f4b]"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void remove(item)}
                  className="min-h-12 rounded-lg px-3 text-sm font-semibold text-[#8a3d00]"
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
