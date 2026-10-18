import { describe, expect, it } from 'vitest'
import type { BatchItem, Expense, OwnerWithdrawal, Sale } from '../../db'
import { calculateWeeklySummary, getWeekToDateRange } from './weeklySummary'

const item: BatchItem = {
  id: 1,
  batchId: 1,
  code: '03HB',
  name: '03HB',
  category: 'Jeans',
  quantity: 20,
  quantityRemaining: 20,
  buyingPrice: 100,
  sellingPrice: 180,
  isDeleted: false,
}

function sale(
  id: number,
  date: Date,
  quantity: number,
  total: number,
  paymentMethod: Sale['paymentMethod'] = 'cash',
  isDeleted = false,
): Sale {
  return {
    id,
    date,
    batchId: 1,
    itemId: 1,
    quantity,
    listPrice: 180,
    buyingPriceAtSale: 100,
    categoryAtSale: 'Jeans',
    unitPrice: total / quantity,
    total,
    paymentMethod,
    note: '',
    isDeleted,
  }
}

const start = new Date(2026, 9, 12, 0, 0, 0)
const end = new Date(2026, 9, 14, 23, 59, 59)

function calculate(
  sales: Sale[],
  expenses: Expense[] = [],
  withdrawals: OwnerWithdrawal[] = [],
) {
  return calculateWeeklySummary({
    range: { start, end },
    sales,
    items: [item],
    expenses,
    withdrawals,
  })
}

describe('weekly money summary', () => {
  it('calculates a partial week and daily sales from records inside its date range', () => {
    const summary = calculate([
      sale(1, new Date(2026, 9, 12, 12), 2, 400),
      sale(2, new Date(2026, 9, 14, 9), 1, 250),
      sale(3, new Date(2026, 9, 11, 12), 5, 1000),
      sale(4, new Date(2026, 9, 15, 12), 5, 1000),
    ])

    expect(summary).toMatchObject({
      totalSales: 650,
      cashReceived: 650,
      creditSales: 0,
      costOfGoodsSold: 300,
      profit: 350,
      withdrawals: 0,
      moneyLeftInBusiness: 350,
    })
    expect(summary.dailySales.map((entry) => entry.total)).toEqual([
      400, 0, 250,
    ])
  })

  it('counts credit sales in profit but not as money received', () => {
    const summary = calculate([
      sale(1, new Date(2026, 9, 12, 12), 2, 400, 'cash'),
      sale(2, new Date(2026, 9, 13, 12), 1, 250, 'credit'),
    ])

    expect(summary).toMatchObject({
      totalSales: 650,
      cashReceived: 400,
      creditSales: 250,
      costOfGoodsSold: 300,
      profit: 350,
      moneyLeftInBusiness: 100,
    })
  })

  it('uses current edited sale values and ignores the soft-deleted prior value', () => {
    const summary = calculate([
      sale(1, new Date(2026, 9, 12, 12), 4, 800, 'cash', true),
      sale(1, new Date(2026, 9, 12, 12), 2, 500),
    ])

    expect(summary).toMatchObject({
      totalSales: 500,
      costOfGoodsSold: 200,
      profit: 300,
    })
  })

  it('subtracts expenses and withdrawals from profit and cash left', () => {
    const expenses: Expense[] = [
      {
        id: 1,
        date: new Date(2026, 9, 13),
        category: 'transport',
        amount: 50,
        note: '',
        isDeleted: false,
      },
    ]
    const withdrawals: OwnerWithdrawal[] = [
      {
        id: 1,
        date: new Date(2026, 9, 13),
        amount: 80,
        note: '',
        isDeleted: false,
      },
    ]
    const summary = calculate(
      [sale(1, new Date(2026, 9, 12, 12), 2, 400)],
      expenses,
      withdrawals,
    )

    expect(summary).toMatchObject({
      profit: 150,
      withdrawals: 80,
      moneyLeftInBusiness: 70,
    })
  })

  it('returns zero totals and zero-valued days when the week has no sales', () => {
    const summary = calculate([sale(1, new Date(2026, 9, 15, 12), 2, 400)])

    expect(summary).toMatchObject({
      totalSales: 0,
      cashReceived: 0,
      creditSales: 0,
      costOfGoodsSold: 0,
      profit: 0,
      withdrawals: 0,
      moneyLeftInBusiness: 0,
    })
    expect(summary.dailySales.map((entry) => entry.total)).toEqual([0, 0, 0])
  })

  it('starts the week on Monday and preserves a partial week through today', () => {
    const range = getWeekToDateRange(new Date(2026, 9, 14, 15, 30))
    expect(range.start).toEqual(new Date(2026, 9, 12, 0, 0, 0))
    expect(range.end).toEqual(new Date(2026, 9, 14, 15, 30))
  })
})
