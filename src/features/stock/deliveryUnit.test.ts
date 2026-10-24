import { describe, expect, it } from 'vitest'
import type { ParsedDeliveryRow } from './receivingImport'
import { validateDeliveryRow } from './receivingImport'

function row(overrides: Partial<ParsedDeliveryRow> = {}): ParsedDeliveryRow {
  return {
    sourceRow: 2,
    code: '03H',
    section: '',
    name: 'Mens trouser',
    category: 'Trousers',
    listedQuantity: 12,
    buyingPrice: 1500,
    errors: [],
    warnings: [],
    ...overrides,
  }
}

describe('delivery row validation and quantity units', () => {
  it('requires a selling price whatever the unit', () => {
    const errors = validateDeliveryRow(row(), {}, 'piece')
    expect(errors).toContain('Enter a selling price.')
  })

  it('checks SP against BP when the unit is pieces', () => {
    const errors = validateDeliveryRow(
      row({ buyingPrice: 1500, sellingPrice: 1200 }),
      {},
      'piece',
    )
    expect(errors).toContain('SP is below BP.')
  })

  it('does NOT compare per-piece SP with a per-bale BP', () => {
    // A bale at 1500 with a piece sold at 1200 is perfectly valid once the
    // bale size is known, so comparing them directly would be wrong.
    const errors = validateDeliveryRow(
      row({ buyingPrice: 1500, sellingPrice: 1200 }),
      {},
      'bale',
    )
    expect(errors).not.toContain('SP is below BP.')
  })

  it('still requires a name or code in bale mode', () => {
    const errors = validateDeliveryRow(
      row({ name: '', code: '', buyingPrice: 1500, sellingPrice: 200 }),
      {},
      'bale',
    )
    expect(errors).toContain('Enter an item name or code.')
  })
})
