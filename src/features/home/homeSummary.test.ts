import { describe, expect, it } from 'vitest'
import type { Batch, BatchItem, Sale } from '../../db'
import {
  buildHomeSummary,
  findLowStock,
  summarizeStock,
  summarizeToday,
  summarizeWeek,
} from './homeSummary'

const NOW = new Date('2026-03-18T12:00:00')

function item(overrides: Partial<BatchItem> = {}): BatchItem {
  return {
    id: 1,
    batchId: 1,
    name: 'Men jeans',
    code: '',
    category: 'Jeans',
    quantity: 10,
    buyingPrice: 900,
    sellingPrice: 1500,
    marketPrice: 0,
    quantityRemaining: 10,
    isDeleted: false,
    ...overrides,
  } as BatchItem
}

function sale(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 1,
    date: NOW,
    batchId: 1,
    itemId: 1,
    quantity: 2,
    listPrice: 1500,
    buyingPriceAtSale: 900,
    categoryAtSale: 'Jeans',
    unitPrice: 1500,
    total: 3000,
    paymentMethod: 'cash',
    note: '',
    isDeleted: false,
    ...overrides,
  } as Sale
}

function batch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: 1,
    name: 'Bale 1',
    buyDate: new Date('2026-03-01T09:00:00'),
    notes: '',
    isDeleted: false,
    ...overrides,
  } as Batch
}

describe('summarizeToday', () => {
  it('totals today only and ignores deleted sales', () => {
    const summary = summarizeToday(
      [
        sale({ id: 1, total: 3000 }),
        sale({ id: 2, total: 1500, quantity: 1 }),
        sale({ id: 3, total: 9999, date: new Date('2026-03-17T12:00:00') }),
        sale({ id: 4, total: 5000, isDeleted: true }),
      ],
      NOW,
    )
    expect(summary.salesTotal).toBe(4500)
    expect(summary.salesCount).toBe(2)
  })

  it('uses the buying price captured with the sale, not today item price', () => {
    const summary = summarizeToday(
      [sale({ quantity: 2, total: 3000, buyingPriceAtSale: 900 })],
      NOW,
    )
    // 3000 revenue - (2 x 900) cost
    expect(summary.profit).toBe(1200)
  })

  it('reports zero for a day with no sales', () => {
    expect(summarizeToday([], NOW)).toEqual({
      salesTotal: 0,
      profit: 0,
      salesCount: 0,
    })
  })
})

describe('findLowStock', () => {
  it('includes items at or below the threshold that still have stock', () => {
    const low = findLowStock([
      item({ id: 1, quantityRemaining: 2, name: 'A' }),
      item({ id: 2, quantityRemaining: 3, name: 'B' }),
      item({ id: 3, quantityRemaining: 4, name: 'C' }),
      item({ id: 4, quantityRemaining: 0, name: 'D' }),
    ])
    expect(low.map((entry) => entry.name)).toEqual(['A', 'B'])
  })

  it('excludes deleted items', () => {
    expect(
      findLowStock([item({ quantityRemaining: 1, isDeleted: true })]),
    ).toHaveLength(0)
  })

  it('sorts by fewest remaining first', () => {
    const low = findLowStock([
      item({ id: 1, quantityRemaining: 3, name: 'three' }),
      item({ id: 2, quantityRemaining: 1, name: 'one' }),
    ])
    expect(low[0].name).toBe('one')
  })
})

describe('summarizeStock', () => {
  it('sums remaining items and their cost value', () => {
    const summary = summarizeStock(
      [batch()],
      [
        item({ id: 1, quantityRemaining: 4, buyingPrice: 900 }),
        item({ id: 2, quantityRemaining: 6, buyingPrice: 100 }),
      ],
      [sale()],
      NOW,
    )
    expect(summary.itemsRemaining).toBe(10)
    expect(summary.costValue).toBe(4 * 900 + 6 * 100)
  })

  it('counts a batch with no recent sales as slow', () => {
    const summary = summarizeStock(
      [batch({ id: 1 }), batch({ id: 2, name: 'Bale 2' })],
      [item()],
      [sale({ batchId: 2 })],
      NOW,
    )
    expect(summary.slowBatchCount).toBe(1)
  })
})

describe('summarizeWeek', () => {
  it('includes sales earlier in the week but not last week', () => {
    const summary = summarizeWeek(
      [
        sale({ id: 1, date: new Date('2026-03-16T10:00:00'), total: 1000 }),
        sale({ id: 2, date: new Date('2026-03-12T10:00:00'), total: 7000 }),
      ],
      [item()],
      NOW,
    )
    expect(summary.sales).toBe(1000)
  })
})

describe('buildHomeSummary', () => {
  it('combines today, stock, low stock and week sections', () => {
    const summary = buildHomeSummary(
      [batch()],
      [item({ quantityRemaining: 2 })],
      [sale()],
      NOW,
    )
    expect(summary.today.salesCount).toBe(1)
    expect(summary.stock.itemsRemaining).toBe(2)
    expect(summary.lowStock).toHaveLength(1)
    expect(summary.week.sales).toBe(3000)
  })
})
