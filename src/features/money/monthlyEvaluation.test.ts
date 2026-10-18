import { describe, expect, it } from 'vitest'
import type { BatchItem, Expense, OwnerWithdrawal, Sale } from '../../db'
import {
  calculateMonthlyEvaluation,
  createMonthlyEvaluationPdf,
  formatMonthlyEvaluationLines,
  getMonthRange,
} from './monthlyEvaluation'
import type { MonthlyEvaluationPdfLabels } from './monthlyEvaluation'

const pdfLabels: MonthlyEvaluationPdfLabels = {
  brand: 'Soko Book - Jua faida yako',
  sales: 'Sales',
  cost: 'Cost of goods',
  profit: 'Profit after expenses',
  margin: 'Overall margin',
  notAvailable: 'N/A',
  expenses: 'Expenses',
  withdrawals: 'Money taken out',
  unpaidCredit: 'Unpaid credit',
  discounts: 'Discounts given',
  byCategory: 'By category:',
  categoryLine:
    '{{category}}: sales {{sales}}, gross profit {{profit}}, margin {{margin}}',
  bestItems: 'Best 5 items (quantity sold):',
  slowestItems: 'Slowest 5 items (quantity sold):',
  itemLine: '{{index}}. {{item}} - {{quantity}} sold',
  itemsToRestock: 'Items to restock:',
  restockLine: '{{item}} - {{quantity}} left (level {{level}})',
  none: 'None',
}

const items: BatchItem[] = [
  {
    id: 1,
    batchId: 1,
    code: '03J',
    name: 'Jeans',
    category: 'Jeans',
    quantity: 10,
    quantityRemaining: 2,
    buyingPrice: 100,
    sellingPrice: 200,
    restockLevel: 3,
    isDeleted: false,
  },
  {
    id: 2,
    batchId: 1,
    code: '04S',
    name: 'Shirt',
    category: 'Shirts',
    quantity: 7,
    quantityRemaining: 7,
    buyingPrice: 200,
    sellingPrice: 400,
    isDeleted: false,
  },
]

function sale(
  id: number,
  date: Date,
  itemId: number,
  quantity: number,
  listPrice: number,
  unitPrice: number,
  buyingPriceAtSale: number,
  paymentMethod: Sale['paymentMethod'] = 'cash',
  isDeleted = false,
): Sale {
  return {
    id,
    date,
    batchId: 1,
    itemId,
    quantity,
    listPrice,
    buyingPriceAtSale,
    categoryAtSale: itemId === 1 ? 'Jeans' : 'Shirts',
    unitPrice,
    total: quantity * unitPrice,
    paymentMethod,
    note: '',
    isDeleted,
  }
}

const sales: Sale[] = [
  sale(1, new Date(2026, 9, 10, 12), 1, 2, 200, 180, 100),
  sale(2, new Date(2026, 9, 20, 12), 2, 1, 400, 400, 200, 'credit'),
  sale(3, new Date(2026, 8, 30, 12), 1, 5, 200, 180, 100),
  sale(4, new Date(2026, 9, 12, 12), 2, 10, 400, 400, 200, 'cash', true),
]

const expenses: Expense[] = [
  {
    id: 1,
    date: new Date(2026, 9, 5),
    category: 'transport',
    amount: 50,
    note: '',
    isDeleted: false,
  },
  {
    id: 2,
    date: new Date(2026, 8, 30),
    category: 'rent',
    amount: 900,
    note: '',
    isDeleted: false,
  },
]

const withdrawals: OwnerWithdrawal[] = [
  {
    id: 1,
    date: new Date(2026, 9, 8),
    amount: 30,
    note: '',
    isDeleted: false,
  },
]

describe('monthly evaluation', () => {
  it('calculates an inclusive month range and excludes adjacent-month records', () => {
    const report = calculateMonthlyEvaluation({
      range: getMonthRange(2026, 9),
      sales,
      items: items.map((item) => ({ ...item, category: 'New category' })),
      expenses,
      withdrawals,
    })

    expect(report).toMatchObject({
      sales: 760,
      costOfGoods: 400,
      profit: 310,
      marginPercent: (310 / 760) * 100,
      expenses: 50,
      withdrawals: 30,
      unpaidCredit: 400,
      discountsGiven: 40,
    })
    expect(report.itemsToRestock.map((item) => item.id)).toEqual([1])
    expect(report.categories).toEqual([
      {
        category: 'Jeans',
        sales: 360,
        costOfGoods: 200,
        profit: 160,
        marginPercent: (160 / 360) * 100,
      },
      {
        category: 'Shirts',
        sales: 400,
        costOfGoods: 200,
        profit: 200,
        marginPercent: 50,
      },
    ])
    expect(report.bestItems.map(({ item }) => item.id)).toEqual([1, 2])
    expect(report.slowestItems.map(({ item }) => item.id)).toEqual([2, 1])
  })

  it('returns no sales or margin for a zero-sales month', () => {
    const report = calculateMonthlyEvaluation({
      range: getMonthRange(2026, 10),
      sales,
      items,
      expenses,
      withdrawals,
    })
    expect(report.sales).toBe(0)
    expect(report.profit).toBe(0)
    expect(report.marginPercent).toBeNull()
    expect(report.categories).toEqual([])
    expect(report.expenses).toBe(0)
    expect(report.withdrawals).toBe(0)
    expect(report.unpaidCredit).toBe(0)
  })

  it('creates a readable PDF report with a valid PDF header and footer', async () => {
    const report = calculateMonthlyEvaluation({
      range: getMonthRange(2026, 9),
      sales,
      items,
      expenses,
      withdrawals,
    })
    const pdf = createMonthlyEvaluationPdf(report, 'October 2026', pdfLabels)

    expect(pdf.type).toBe('application/pdf')
    const content = await pdf.text()
    expect(content.startsWith('%PDF-1.4')).toBe(true)
    expect(content).toContain('October 2026')
    expect(content).toContain('Profit after expenses:')
    expect(content.endsWith('%%EOF')).toBe(true)
    expect(
      formatMonthlyEvaluationLines(report, 'October 2026', pdfLabels),
    ).toContain('Items to restock:')
  })
})
