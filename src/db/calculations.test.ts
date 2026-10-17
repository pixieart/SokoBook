import { describe, expect, it } from 'vitest'
import {
  batchProfit,
  marginPercent,
  markupPercent,
  profitPerPiece,
  stockValueAtBP,
  stockValueAtSP,
} from './calculations'

describe('item profit and stock calculations', () => {
  it('calculates profit per piece, margin, and markup', () => {
    expect(profitPerPiece(1200, 1800)).toBe(600)
    expect(marginPercent(1200, 1800)).toBeCloseTo(33.3333)
    expect(markupPercent(1200, 1800)).toBe(50)
  })

  it('returns null for missing prices or a zero percentage denominator', () => {
    expect(profitPerPiece(undefined, 1800)).toBeNull()
    expect(profitPerPiece(1200, undefined)).toBeNull()
    expect(marginPercent(1200, 0)).toBeNull()
    expect(markupPercent(0, 1800)).toBeNull()
  })

  it('calculates projected batch profit from every item quantity', () => {
    expect(
      batchProfit([
        { quantity: 10, buyingPrice: 1200, sellingPrice: 1800 },
        { quantity: 5, buyingPrice: 1000, sellingPrice: 1500 },
      ]),
    ).toBe(8500)
    expect(
      batchProfit([{ quantity: 1, buyingPrice: 0, sellingPrice: 100 }]),
    ).toBe(100)
    expect(
      batchProfit([{ quantity: 1, buyingPrice: 100, sellingPrice: 0 }]),
    ).toBe(-100)
    expect(batchProfit([{ quantity: 1, buyingPrice: 100 }])).toBeNull()
  })

  it('values remaining stock at buying and selling prices', () => {
    const items = [
      { quantityRemaining: 3, buyingPrice: 100, sellingPrice: 150 },
      { quantityRemaining: 2, buyingPrice: 200, sellingPrice: 300 },
    ]
    expect(stockValueAtBP(items)).toBe(700)
    expect(stockValueAtSP(items)).toBe(1050)
  })

  it('returns null if a stock value cannot be calculated from missing prices', () => {
    const items = [
      { quantityRemaining: 2, buyingPrice: 100, sellingPrice: 150 },
      {
        quantityRemaining: 1,
        sellingPrice: 200,
      },
    ]
    expect(stockValueAtBP(items)).toBeNull()
    expect(stockValueAtSP(items)).toBe(500)
  })
})
