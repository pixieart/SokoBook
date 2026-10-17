import { describe, expect, it } from 'vitest'
import {
  createPackingListTemplateCsv,
  parseCsv,
  suggestColumnMapping,
  validatePackingListRows,
} from './packingListImport'

describe('packing list file import', () => {
  it('matches messy supplier column names to packing list fields', () => {
    expect(
      suggestColumnMapping([
        'Item Description',
        'Clothing Type',
        'Qty pcs',
        'B.P. each',
        'S.P. per piece',
        'Market price KES',
      ]),
    ).toEqual({
      name: 'Item Description',
      category: 'Clothing Type',
      quantity: 'Qty pcs',
      buyingPrice: 'B.P. each',
      sellingPrice: 'S.P. per piece',
      marketPrice: 'Market price KES',
    })
  })

  it('validates rows and highlights missing prices, invalid numbers, and SP below BP', () => {
    const headers = [
      'Description',
      'Type',
      'Qty',
      'Buying Price',
      'Selling Price',
      'Market',
    ]
    const rows = [
      ['Good jeans', 'Jeans', '4', '1,000', '1,500', '1,800'],
      ['No SP', 'Jeans', '3', '900', '', ''],
      ['Text qty', 'Jeans', 'many', '900', '1,400', ''],
      ['Loss item', 'Jeans', '2', '1,200', '1,000', ''],
    ]
    const preview = validatePackingListRows(
      headers,
      rows,
      suggestColumnMapping(headers),
    )

    expect(preview[0]).toMatchObject({
      rowNumber: 2,
      item: {
        name: 'Good jeans',
        quantity: 4,
        buyingPrice: 1000,
        sellingPrice: 1500,
        marketPrice: 1800,
      },
      errors: [],
    })
    expect(preview[1].errors).toContain('Add both BP and SP.')
    expect(preview[2].errors).toContain('Quantity must be a number above zero.')
    expect(preview[3].errors).toContain('SP is below BP.')
    expect(preview.slice(1).every((row) => row.item === null)).toBe(true)
  })

  it('reads quoted CSV cells, embedded commas, and escaped quotes', () => {
    expect(
      parseCsv('Name,Category,Quantity\n"Jeans, blue","Men ""regular""",4\n'),
    ).toEqual({
      headers: ['Name', 'Category', 'Quantity'],
      rows: [['Jeans, blue', 'Men "regular"', '4']],
    })
  })

  it('creates a CSV template with the expected columns and two sample rows', () => {
    const template = parseCsv(createPackingListTemplateCsv())
    expect(template.headers).toEqual([
      'Name',
      'Category',
      'Quantity',
      'BP',
      'SP',
      'Market Price',
    ])
    expect(template.rows).toHaveLength(2)
    expect(template.rows[0]).toEqual([
      'Men jeans',
      'Jeans',
      '12',
      '900',
      '1500',
      '1800',
    ])
  })
})
