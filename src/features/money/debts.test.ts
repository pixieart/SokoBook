import { describe, expect, it } from 'vitest'
import type { DebtPayment, Sale } from '../../db'
import { calculateDebts } from './debts'

const creditSale = (id: number, customerName: string, total: number): Sale =>
  ({
    id,
    date: new Date('2026-10-18T10:00:00'),
    batchId: 1,
    itemId: 1,
    quantity: 1,
    listPrice: total,
    buyingPriceAtSale: 10,
    categoryAtSale: 'Clothes',
    unitPrice: total,
    total,
    paymentMethod: 'credit',
    customerName,
    note: '',
    isDeleted: false,
  }) satisfies Sale

describe('debt balances', () => {
  it('groups customer credit sales and applies multiple partial payments', () => {
    const sales = [
      creditSale(1, 'Amina', 1200),
      creditSale(2, ' Amina ', 800),
      creditSale(3, 'Musa', 400),
    ]
    const payments: DebtPayment[] = [
      {
        id: 1,
        saleId: 1,
        date: new Date('2026-10-18T12:00:00'),
        amount: 300,
        note: '',
        isDeleted: false,
      },
      {
        id: 2,
        saleId: 1,
        date: new Date('2026-10-18T13:00:00'),
        amount: 200,
        note: '',
        isDeleted: false,
      },
      {
        id: 3,
        saleId: 2,
        date: new Date('2026-10-18T14:00:00'),
        amount: 800,
        note: '',
        isDeleted: false,
      },
    ]

    const result = calculateDebts(sales, payments)

    expect(result.totalOwed).toBe(1100)
    expect(result.customers).toHaveLength(2)
    expect(
      result.customers.find((customer) => customer.customerName === 'Amina'),
    ).toMatchObject({
      totalOwed: 700,
      sales: [
        { paid: 500, balance: 700 },
        { paid: 800, balance: 0 },
      ],
    })
  })

  it('ignores removed sales and removed payments', () => {
    const sale = creditSale(1, 'Amina', 1000)
    const payment: DebtPayment = {
      id: 1,
      saleId: 1,
      date: new Date(),
      amount: 200,
      note: '',
      isDeleted: true,
    }

    expect(
      calculateDebts([{ ...sale, isDeleted: true }], [payment]).totalOwed,
    ).toBe(0)
    expect(calculateDebts([sale], [payment]).totalOwed).toBe(1000)
  })
})
