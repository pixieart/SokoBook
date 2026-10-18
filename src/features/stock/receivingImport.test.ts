import { describe, expect, it } from 'vitest'
import {
  detectReceivingHeader,
  parseCsvGrid,
  parseReceivingSheet,
  suggestReceivingColumnMapping,
  validateDeliveryRow,
} from './receivingImport'

describe('receiving workbook layouts', () => {
  it('finds a header below a title, carries section headings, skips totals, and reads extra costs', () => {
    const grid = [
      ['FAKE-LOT-01', null, null, null, null],
      ['CODE', 'DESCRIPTION', 'PRICE', 'QUANTITY', 'AMOUNT'],
      ['A-01', 'Fake coat', 1000, 1, 1000],
      ['Small Bales Area', null, null, null, null],
      ['B-02', null, 500, 2, 1000],
      ['ADDITION', null, null, null, 250],
      ['TOTAL', null, null, 3, 2250],
      [null, 'Container No:', 'FAKE-CONTAINER', null, null],
      [null, 'Seal No:', 'FAKE-SEAL', null, null],
    ] as const

    const parsed = parseReceivingSheet(grid)
    expect(parsed?.header.rowIndex).toBe(1)
    expect(parsed?.reference).toBe('FAKE-LOT-01')
    expect(parsed?.rows).toMatchObject([
      {
        code: 'A-01',
        name: 'Fake coat',
        section: 'Uncategorised',
        category: 'Uncategorised',
        listedAmount: 1000,
        hasDescription: true,
      },
      {
        code: 'B-02',
        name: 'B-02',
        section: 'Small Bales Area',
        category: 'Small Bales Area',
        listedAmount: 1000,
        hasDescription: false,
      },
    ])
    expect(parsed?.rows).toHaveLength(2)
    expect(parsed).toMatchObject({
      extraCosts: 250,
      fileTotal: 2250,
      calculatedTotal: 2250,
      totalMatches: true,
      containerNumber: 'FAKE-CONTAINER',
      sealNumber: 'FAKE-SEAL',
    })
  })

  it('detects Swahili headings after blank rows and maps one supplier price as BP', () => {
    const grid = [
      [''],
      ['LISTI YA BIDHAA'],
      [''],
      ['MSIMBO', 'MAELEZO', 'IDADI', 'GHARAMA', 'JUMLA'],
      ['C-01', 'Shati ya majaribio', 4, 500, 2000],
      ['TOTAL', null, 4, null, 2000],
    ] as const
    const header = detectReceivingHeader(grid)
    expect(header?.rowIndex).toBe(3)
    expect(header?.mapping).toMatchObject({
      name: 'MAELEZO',
      code: 'MSIMBO',
      quantity: 'IDADI',
      buyingPrice: 'GHARAMA',
      amount: 'JUMLA',
    })
    const parsed = parseReceivingSheet(grid)
    expect(parsed?.rows).toHaveLength(1)
    expect(parsed?.rows[0]).toMatchObject({
      name: 'Shati ya majaribio',
      listedQuantity: 4,
      buyingPrice: 500,
    })
    expect(parsed?.rows[0]).not.toHaveProperty('sellingPrice')
  })

  it('uses supplier section and code to distinguish repeated codes with different prices', () => {
    const grid = [
      ['FAKE-LOT-03'],
      ['CODE', 'DESCRIPTION', 'PRICE', 'QTY', 'AMOUNT'],
      ['X-01', 'Sample trouser', 800, 2, 1600],
      ['Small Bales Area'],
      ['X-01', 'Sample trouser', 600, 2, 1200],
      ['TOTAL', null, null, 4, 2800],
    ] as const
    const parsed = parseReceivingSheet(grid)
    expect(
      parsed?.rows.map((row) => [row.code, row.section, row.buyingPrice]),
    ).toEqual([
      ['X-01', 'Uncategorised', 800],
      ['X-01', 'Small Bales Area', 600],
    ])
    expect(parsed?.rows.every((row) => row.errors.length === 0)).toBe(true)
    expect(parsed?.rows.every((row) => row.warnings.length === 0)).toBe(true)
    expect(parsed?.totalMatches).toBe(true)
  })

  it('keeps codes as trimmed uppercase text and permits blank descriptions', () => {
    const grid = [
      ['CODE', 'DESCRIPTION', 'PRICE', 'QUANTITY', 'AMOUNT'],
      [' 03hB ', '', 5000, 1, 5000],
      ['03HB', '', 4500, 1, 4500],
    ] as const
    const parsed = parseReceivingSheet(grid)
    expect(parsed?.rows.map((row) => row.code)).toEqual(['03HB', '03HB'])
    expect(parsed?.rows.map((row) => row.name)).toEqual(['03HB', '03HB'])
    expect(parsed?.rows.every((row) => row.errors.length === 0)).toBe(true)
    expect(parsed?.rows.every((row) => row.warnings.length === 1)).toBe(true)
  })

  it('remembers descriptions for supplier codes independent of code casing', () => {
    const grid = [
      ['CODE', 'DESCRIPTION', 'PRICE', 'QUANTITY', 'AMOUNT'],
      ['03hb', '', 5000, 1, 5000],
    ] as const
    const parsed = parseReceivingSheet(grid, undefined, {
      'uncategorised|03Hb': 'Fake trousers',
    })
    expect(parsed?.rows[0]).toMatchObject({
      code: '03HB',
      name: 'Fake trousers',
      hasDescription: true,
      errors: [],
    })
  })

  it('reports invalid quantities, prices, and selling prices', () => {
    const grid = [
      ['CODE', 'ITEM', 'QTY', 'COST', 'SELLING PRICE'],
      ['D-01', 'Fake shirt', 'two', '400', '600'],
      ['D-02', 'Fake shirt', 1, 400, 300],
    ] as const
    const parsed = parseReceivingSheet(grid)
    expect(parsed?.rows[0].errors).toContain(
      'Quantity must be a number above zero.',
    )
    expect(parsed?.rows[1].warnings).toEqual([])
    expect(
      validateDeliveryRow(parsed!.rows[0], { sellingPrice: '300' }),
    ).toContain('SP is below BP.')
  })

  it('reports missing and non-numeric buying or selling prices', () => {
    const grid = [
      ['ITEM', 'QTY', 'BP', 'SP'],
      ['Fake vest', 2, '', 'not a price'],
    ] as const
    const parsed = parseReceivingSheet(grid)
    expect(parsed?.rows[0].errors).toContain(
      'BP must be a number at or above zero.',
    )
    expect(validateDeliveryRow(parsed!.rows[0])).toContain(
      'Enter a selling price.',
    )
  })

  it('parses CSV rows that have title and blank lines above the headings', () => {
    const grid = parseCsvGrid(
      'FAKE-CSV-01\n\nCODE,DESCRIPTION,PRICE,QUANTITY,AMOUNT\nCSV-1,Sample cap,200,3,600\nTOTAL,,,3,600',
    )
    const parsed = parseReceivingSheet(grid)
    expect(parsed?.reference).toBe('FAKE-CSV-01')
    expect(parsed?.rows).toHaveLength(1)
    expect(parsed?.totalMatches).toBe(true)
  })

  it('offers editable guesses for common headers', () => {
    expect(
      suggestReceivingColumnMapping([
        'Product Description',
        'Item Code',
        'Category',
        'Qty',
        'BP',
        'Selling Price',
      ]),
    ).toMatchObject({
      name: 'Product Description',
      code: 'Item Code',
      category: 'Category',
      quantity: 'Qty',
      buyingPrice: 'BP',
      sellingPrice: 'Selling Price',
    })
  })

  it('does not use an item-code header as the item description', () => {
    expect(
      suggestReceivingColumnMapping([
        'Item Code',
        'Description',
        'Quantity',
        'Price',
      ]),
    ).toMatchObject({
      code: 'Item Code',
      name: 'Description',
      quantity: 'Quantity',
      buyingPrice: 'Price',
    })
  })
})
