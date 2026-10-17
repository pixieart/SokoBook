import { describe, expect, it } from 'vitest'
import type { BatchItem } from '../../db'
import {
  calculateGeneralStockTotals,
  isItemSlowMoving,
  isLowStock,
  matchesGeneralStockFilter,
} from './generalStockMetrics'

describe('general stock metrics', () => {
  it('calculates totals from remaining units using hand-checkable prices', () => {
    expect(
      calculateGeneralStockTotals([
        { quantityRemaining: 12, buyingPrice: 900, sellingPrice: 1500 },
        { quantityRemaining: 8, buyingPrice: 1100, sellingPrice: 1800 },
      ]),
    ).toEqual({
      valueAtBP: 19600,
      valueAtSP: 32400,
      expectedProfit: 12800,
    })
  })

  it('returns unavailable expected profit if a required price is missing', () => {
    expect(
      calculateGeneralStockTotals([
        {
          quantityRemaining: 1,
          buyingPrice: 100,
        },
      ]),
    ).toEqual({
      valueAtBP: 100,
      valueAtSP: null,
      expectedProfit: null,
    })
  })

  it('matches low stock only when a restock level exists and is reached', () => {
    const lowItem = {
      quantityRemaining: 3,
      restockLevel: 3,
    } as BatchItem
    expect(isLowStock(lowItem)).toBe(true)
    expect(
      isLowStock({ quantityRemaining: 4, restockLevel: 3 } as BatchItem),
    ).toBe(false)
    expect(isLowStock({ quantityRemaining: 0 } as BatchItem)).toBe(false)
    expect(matchesGeneralStockFilter('low', lowItem, null)).toBe(true)
    expect(matchesGeneralStockFilter('all', lowItem, null)).toBe(true)
  })

  it('treats items without recent sales as slow moving', () => {
    const now = new Date('2026-10-17T12:00:00')
    expect(isItemSlowMoving(null, now)).toBe(true)
    expect(isItemSlowMoving(new Date('2026-10-03T12:00:00'), now)).toBe(true)
    expect(isItemSlowMoving(new Date('2026-10-01T11:59:59'), now)).toBe(true)
    expect(isItemSlowMoving(new Date('2026-10-10T12:00:00'), now)).toBe(false)
    expect(
      matchesGeneralStockFilter(
        'slow',
        { quantityRemaining: 2 } as BatchItem,
        new Date('2026-10-01T00:00:00'),
        now,
      ),
    ).toBe(true)
  })
})
