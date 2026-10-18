import { describe, expect, it } from 'vitest'
import type { BatchItem, RestockOrder, Sale } from '../../db'
import { getFastAndSlowMovers, getRestockSuggestions } from './restock'

const now = new Date(2026, 9, 18, 12)
const items: BatchItem[] = [
  {
    id: 1,
    batchId: 1,
    code: '03HB',
    name: '03HB',
    category: 'Jeans',
    quantity: 20,
    quantityRemaining: 2,
    buyingPrice: 100,
    sellingPrice: 180,
    restockLevel: 3,
    isDeleted: false,
  },
  {
    id: 2,
    batchId: 1,
    code: '03K',
    name: '03K',
    category: 'Jeans',
    quantity: 10,
    quantityRemaining: 5,
    buyingPrice: 80,
    sellingPrice: 150,
    restockLevel: 5,
    isDeleted: false,
  },
  {
    id: 3,
    batchId: 1,
    code: 'SLOW',
    name: 'Slow item',
    category: 'Shirts',
    quantity: 8,
    quantityRemaining: 8,
    buyingPrice: 50,
    sellingPrice: 100,
    isDeleted: false,
  },
]

function sale(
  id: number,
  itemId: number,
  quantity: number,
  date: Date,
  isDeleted = false,
): Sale {
  return {
    id,
    date,
    batchId: 1,
    itemId,
    quantity,
    listPrice: 180,
    buyingPriceAtSale: 100,
    categoryAtSale: 'Jeans',
    unitPrice: 150,
    total: quantity * 150,
    paymentMethod: 'cash',
    note: '',
    isDeleted,
  }
}

describe('restock suggestions and item movement', () => {
  it('suggests quantities from the last 30 days of sales', () => {
    const suggestions = getRestockSuggestions(
      items,
      [
        sale(1, 1, 8, new Date(2026, 9, 10)),
        sale(2, 1, 4, new Date(2026, 8, 1)),
        sale(3, 1, 2, new Date(2026, 9, 12), true),
      ],
      [],
      now,
    )
    expect(
      suggestions.map((entry) => [
        entry.item.id,
        entry.soldInLast30Days,
        entry.suggestedQuantity,
      ]),
    ).toEqual([
      [1, 8, 6],
      [2, 0, 1],
    ])
  })

  it('shows ordered restocks until a delivery marks them received', () => {
    const order: RestockOrder = {
      id: 5,
      itemId: 1,
      suggestedQuantity: 6,
      status: 'ordered',
      orderedAt: new Date(2026, 9, 17),
    }
    expect(getRestockSuggestions(items, [], [order], now)[0].order).toEqual(
      order,
    )
    expect(
      getRestockSuggestions(
        items,
        [],
        [{ ...order, status: 'received' }],
        now,
      )[0].order?.status,
    ).toBe('received')
  })

  it('ranks fast and slow movers using only active sales in the last 30 days', () => {
    const movement = getFastAndSlowMovers(
      items,
      [
        sale(1, 1, 10, new Date(2026, 9, 10)),
        sale(2, 2, 2, new Date(2026, 9, 10)),
        sale(3, 3, 100, new Date(2026, 8, 1)),
        sale(4, 2, 20, new Date(2026, 9, 10), true),
      ],
      now,
    )
    expect(movement.fast.map((item) => item.id)).toEqual([1, 2])
    expect(movement.slow.map((item) => item.id)).toEqual([3, 2, 1])
  })
})
