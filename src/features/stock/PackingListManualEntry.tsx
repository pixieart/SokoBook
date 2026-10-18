import { useTranslation } from 'react-i18next'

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
  translationKey: string
  type: 'text' | 'number'
}[] = [
  { key: 'name', translationKey: 'name', type: 'text' },
  { key: 'category', translationKey: 'category', type: 'text' },
  { key: 'quantity', translationKey: 'quantity', type: 'number' },
  { key: 'buyingPrice', translationKey: 'bpEach', type: 'number' },
  { key: 'sellingPrice', translationKey: 'spEach', type: 'number' },
  { key: 'marketPrice', translationKey: 'marketPrice', type: 'number' },
  {
    key: 'restockLevel',
    translationKey: 'restockLevel',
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
  const { t } = useTranslation()
  return (
    <section className="space-y-4" aria-labelledby="manual-entry-heading">
      <div>
        <h2 id="manual-entry-heading" className="text-xl font-bold">
          {t('packing.addHand')}
        </h2>
        <p className="mt-1 text-sm text-[#5d6e62]">{t('packing.addHelp')}</p>
      </div>

      {rows.map((row, index) => (
        <fieldset
          key={row.key}
          className="space-y-3 rounded-2xl border border-[#dfe7df] bg-white p-4"
        >
          <div className="flex items-center justify-between">
            <legend className="font-semibold">
              {t('packing.item', { number: index + 1 })}
            </legend>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onDuplicate(row.key)}
                className="min-h-12 rounded-lg px-3 text-sm font-semibold text-[#087f4b]"
              >
                {t('packing.duplicate')}
              </button>
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemove(row.key)}
                  aria-label={t('packing.removeItem', { number: index + 1 })}
                  className="min-h-12 rounded-lg px-3 text-sm font-semibold text-[#8a3d00]"
                >
                  {t('packing.remove')}
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {fields.map(({ key, translationKey, type }) => (
              <label
                key={key}
                className={
                  key === 'name' || key === 'category'
                    ? 'col-span-2 text-sm font-medium text-[#5d6e62]'
                    : 'text-sm font-medium text-[#5d6e62]'
                }
              >
                {t(`packing.${translationKey}`)}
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
        {t('packing.addAnother')}
      </button>
      <button
        type="button"
        disabled={isSaving}
        onClick={onSave}
        className="min-h-14 w-full rounded-xl bg-[#087f4b] px-4 font-bold text-white disabled:opacity-50"
      >
        {isSaving ? t('packing.saving') : t('packing.save')}
      </button>
    </section>
  )
}
