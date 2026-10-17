export interface ManualPackingRow {
  key: string
  name: string
  category: string
  quantity: string
  buyingPrice: string
  sellingPrice: string
  marketPrice: string
  restockLevel: string
}

interface PackingListManualEntryProps {
  rows: ManualPackingRow[]
  isSaving: boolean
  onChange: (
    key: string,
    field: keyof Omit<ManualPackingRow, 'key'>,
    value: string,
  ) => void
  onAdd: () => void
  onDuplicate: (key: string) => void
  onRemove: (key: string) => void
  onSave: () => void
}

const fields: {
  key: keyof Omit<ManualPackingRow, 'key'>
  label: string
  type: 'text' | 'number'
}[] = [
  { key: 'name', label: 'Item name', type: 'text' },
  { key: 'category', label: 'Category', type: 'text' },
  { key: 'quantity', label: 'Quantity', type: 'number' },
  { key: 'buyingPrice', label: 'BP each (KES)', type: 'number' },
  { key: 'sellingPrice', label: 'SP each (KES)', type: 'number' },
  { key: 'marketPrice', label: 'Market price (optional)', type: 'number' },
  {
    key: 'restockLevel',
    label: 'Low stock alert at (optional)',
    type: 'number',
  },
]

export function PackingListManualEntry({
  rows,
  isSaving,
  onChange,
  onAdd,
  onDuplicate,
  onRemove,
  onSave,
}: PackingListManualEntryProps) {
  return (
    <section className="space-y-4" aria-labelledby="manual-entry-heading">
      <div>
        <h2 id="manual-entry-heading" className="text-xl font-bold">
          Add items by hand
        </h2>
        <p className="mt-1 text-sm text-[#5d6e62]">
          Add one clothing type per row.
        </p>
      </div>

      {rows.map((row, index) => (
        <fieldset
          key={row.key}
          className="space-y-3 rounded-2xl border border-[#dfe7df] bg-white p-4"
        >
          <div className="flex items-center justify-between">
            <legend className="font-semibold">Item {index + 1}</legend>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onDuplicate(row.key)}
                className="min-h-12 rounded-lg px-3 text-sm font-semibold text-[#087f4b]"
              >
                Duplicate
              </button>
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemove(row.key)}
                  aria-label={`Remove item ${index + 1}`}
                  className="min-h-12 rounded-lg px-3 text-sm font-semibold text-[#8a3d00]"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {fields.map(({ key, label, type }) => (
              <label
                key={key}
                className={
                  key === 'name' || key === 'category'
                    ? 'col-span-2 text-sm font-medium text-[#5d6e62]'
                    : 'text-sm font-medium text-[#5d6e62]'
                }
              >
                {label}
                <input
                  type={type}
                  min={type === 'number' ? '0' : undefined}
                  step={type === 'number' ? 'any' : undefined}
                  inputMode={type === 'number' ? 'decimal' : undefined}
                  value={row[key]}
                  onChange={(event) =>
                    onChange(row.key, key, event.target.value)
                  }
                  className="mt-1 min-h-12 w-full rounded-xl border border-[#d5dfd7] bg-[#fbfcfa] px-3 text-base font-normal text-[#19291f] outline-none focus:border-[#087f4b] focus:ring-2 focus:ring-[#087f4b]/20"
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <button
        type="button"
        onClick={onAdd}
        className="min-h-12 w-full rounded-xl border border-[#087f4b] bg-white px-4 font-semibold text-[#087f4b]"
      >
        + Add another item
      </button>
      <button
        type="button"
        disabled={isSaving}
        onClick={onSave}
        className="min-h-14 w-full rounded-xl bg-[#087f4b] px-4 font-bold text-white disabled:opacity-50"
      >
        {isSaving ? 'Saving items…' : 'Save packing list'}
      </button>
    </section>
  )
}
