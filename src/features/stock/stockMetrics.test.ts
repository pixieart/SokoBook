import { describe, expect, it } from 'vitest'
import type { Batch, BatchItem, Sale } from '../../db'
import {
  calculateBatchProfitSoFar,
  getBatchStockSummary,
  isSlowStock,
  SLOW_STOCK_DAYS,
} from './stockMetrics'

const batch: Batch = {
  id: 1,
  name: 'Jeans',
  buyDate: new Date('2026-10-01T00:00:00'),
  notes: '',
  isDeleted: false,
}

describe('stock screen metrics', () => {
  it('calculates sold, remaining, and progress across batch items', () => {
    expect(
      getBatchStockSummary([
        { quantity: 10, quantityRemaining: 6 },
        { quantity: 5, quantityRemaining: 1 },
      ]),
    ).toEqual({
      totalQuantity: 15,
      remainingQuantity: 7,
      soldQuantity: 8,
      percentSold: (8 / 15) * 100,
    })
    expect(getBatchStockSummary([]).percentSold).toBe(0)
  })

  it('marks stock slow when no sale happened within the last 14 days', () => {
    const now = new Date('2026-10-17T12:00:00')
    const sale = {
      batchId: batch.id,
      date: new Date('2026-10-01T12:00:00'),
    } as Sale
    expect(SLOW_STOCK_DAYS).toBe(14)
    expect(isSlowStock(batch, [], now)).toBe(true)
    expect(isSlowStock(batch, [sale], now)).toBe(true)
    expect(
      isSlowStock(
        batch,
        [{ ...sale, date: new Date('2026-10-10T12:00:00') }],
        now,
      ),
    ).toBe(false)
  })

  it('calculates realized profit from revenue minus the buying cost of sold units', () => {
    const items = [
      { id: 4, buyingPrice: 100 } as BatchItem,
      { id: 5, buyingPrice: 250 } as BatchItem,
    ]
    const sales = [
      { itemId: 4, quantity: 2, total: 400, isDeleted: false } as Sale,
      { itemId: 5, quantity: 1, total: 400, isDeleted: false } as Sale,
      { itemId: 4, quantity: 1, total: 200, isDeleted: true } as Sale,
    ]
    expect(calculateBatchProfitSoFar(items, sales)).toBe(350)
  })
})
