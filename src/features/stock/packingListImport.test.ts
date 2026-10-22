import { describe, expect, it } from 'vitest'
import {
  createPackingListTemplateCsv,
  parseCsv,
  perPiecePrice,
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

describe('perPiecePrice', () => {
  it('divides a bale total by the piece count', () => {
    expect(perPiecePrice(18000, 12)).toBe(1500)
  })

  it('rounds up so cost is never understated', () => {
    // 10000 / 3 = 3333.33; storing 3333 would understate what the trader paid.
    expect(perPiecePrice(10000, 3)).toBe(3334)
  })

  it('leaves an exact division unchanged', () => {
    expect(perPiecePrice(9000, 12)).toBe(750)
  })

  it('returns NaN for a zero or negative quantity', () => {
    expect(perPiecePrice(1000, 0)).toBeNaN()
    expect(perPiecePrice(1000, -2)).toBeNaN()
  })
})

describe('validatePackingListRows with per-bale prices', () => {
  const headers = ['Item', 'Category', 'Qty', 'BP', 'SP']
  const mapping = {
    name: 'Item',
    category: 'Category',
    quantity: 'Qty',
    buyingPrice: 'BP',
    sellingPrice: 'SP',
  } as const

  it('converts bale totals to per-piece prices', () => {
    const [row] = validatePackingListRows(
      headers,
      [['Men jeans', 'Jeans', 12, 18000, 24000]],
      mapping,
      true,
    )
    expect(row.item).toMatchObject({
      quantity: 12,
      buyingPrice: 1500,
      sellingPrice: 2000,
    })
  })

  it('leaves prices untouched when the sheet is already per piece', () => {
    const [row] = validatePackingListRows(
      headers,
      [['Men jeans', 'Jeans', 12, 900, 1500]],
      mapping,
      false,
    )
    expect(row.item).toMatchObject({ buyingPrice: 900, sellingPrice: 1500 })
  })

  it('judges SP below BP against converted prices', () => {
    const [valid] = validatePackingListRows(
      headers,
      [['Men jeans', 'Jeans', 12, 18000, 24000]],
      mapping,
      true,
    )
    expect(valid.errors).toHaveLength(0)

    const [invalid] = validatePackingListRows(
      headers,
      [['Men jeans', 'Jeans', 12, 30000, 24000]],
      mapping,
      true,
    )
    expect(invalid.errors).toContain('SP is below BP.')
    expect(invalid.item).toBeNull()
  })

  it('still requires a valid quantity before dividing', () => {
    const [row] = validatePackingListRows(
      headers,
      [['Men jeans', 'Jeans', 0, 18000, 24000]],
      mapping,
      true,
    )
    expect(row.item).toBeNull()
    expect(row.errors.length).toBeGreaterThan(0)
  })

  it('converts the optional market price too', () => {
    const [row] = validatePackingListRows(
      [...headers, 'Market'],
      [['Men jeans', 'Jeans', 12, 18000, 24000, 30000]],
      { ...mapping, marketPrice: 'Market' },
      true,
    )
    expect(row.item).toMatchObject({ marketPrice: 2500 })
  })
})

describe('item codes in packing lists', () => {
  const headers = ['Code', 'Description', 'Category', 'Qty', 'BP', 'SP']
  const mapping = {
    code: 'Code',
    name: 'Description',
    category: 'Category',
    quantity: 'Qty',
    buyingPrice: 'BP',
    sellingPrice: 'SP',
  } as const

  it('keeps the code on the imported item, normalised', () => {
    const [row] = validatePackingListRows(
      headers,
      [[' 03hb ', 'Mens trouser', 'Trousers', 12, 1500, 2400]],
      mapping,
    )
    expect(row.item).toMatchObject({ code: '03HB', name: 'Mens trouser' })
  })

  it('accepts a row with a code but no description', () => {
    const [row] = validatePackingListRows(
      headers,
      [['03H', '', 'Trousers', 12, 1500, 2400]],
      mapping,
    )
    expect(row.errors).toHaveLength(0)
    expect(row.item).toMatchObject({ code: '03H', name: '' })
  })

  it('accepts a row with a description but no code', () => {
    const [row] = validatePackingListRows(
      headers,
      [['', 'Mens trouser', 'Trousers', 12, 1500, 2400]],
      mapping,
    )
    expect(row.errors).toHaveLength(0)
    expect(row.item).not.toHaveProperty('code')
  })

  it('rejects a row with neither a code nor a description', () => {
    const [row] = validatePackingListRows(
      headers,
      [['', '', 'Trousers', 12, 1500, 2400]],
      mapping,
    )
    expect(row.errors).toContain('Add an item code or name.')
    expect(row.item).toBeNull()
  })

  it('flags a code repeated within the same file', () => {
    const preview = validatePackingListRows(
      headers,
      [
        ['03H', 'Mens trouser', 'Trousers', 12, 1500, 2400],
        ['03h', 'Mens trouser again', 'Trousers', 6, 1500, 2400],
      ],
      mapping,
    )
    expect(preview[0].errors).toContain(
      'This item code appears twice in the file.',
    )
    expect(preview[1].errors).toContain(
      'This item code appears twice in the file.',
    )
    expect(preview.every((row) => row.item === null)).toBe(true)
  })

  it('does not treat an absent code column as a duplicate', () => {
    const [row] = validatePackingListRows(
      ['Item', 'Category', 'Qty', 'BP', 'SP'],
      [['Mens trouser', 'Trousers', 12, 1500, 2400]],
      {
        name: 'Item',
        category: 'Category',
        quantity: 'Qty',
        buyingPrice: 'BP',
        sellingPrice: 'SP',
      },
    )
    expect(row.errors).toHaveLength(0)
  })

  it('maps a supplier CODE header automatically', () => {
    expect(
      suggestColumnMapping(['CODE', 'DESCRIPTION', 'QTY', 'BP', 'SP']),
    ).toMatchObject({ code: 'CODE', name: 'DESCRIPTION' })
  })
})
