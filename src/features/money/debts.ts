import type { DebtPayment, Sale } from '../../db'

export interface DebtSaleBalance {
  sale: Sale
  paid: number
  balance: number
  payments: DebtPayment[]
}

export interface CustomerDebt {
  customerName: string
  sales: DebtSaleBalance[]
  totalOwed: number
}

export function calculateDebts(
  sales: readonly Sale[],
  payments: readonly DebtPayment[],
): { customers: CustomerDebt[]; totalOwed: number } {
  const paymentsBySale = new Map<number, DebtPayment[]>()
  for (const payment of payments) {
    if (payment.isDeleted) continue
    const rows = paymentsBySale.get(payment.saleId) ?? []
    rows.push(payment)
    paymentsBySale.set(payment.saleId, rows)
  }

  const byCustomer = new Map<string, CustomerDebt>()
  for (const sale of sales) {
    if (sale.isDeleted || sale.paymentMethod !== 'credit') continue
    const customerName = sale.customerName?.trim() ?? ''
    const key = customerName.toLocaleLowerCase()
    const debt = byCustomer.get(key) ?? {
      customerName,
      sales: [],
      totalOwed: 0,
    }
    const salePayments = (paymentsBySale.get(sale.id) ?? []).sort(
      (left, right) => left.date.getTime() - right.date.getTime(),
    )
    const paid = salePayments.reduce((sum, payment) => sum + payment.amount, 0)
    const balance = Math.max(0, sale.total - paid)
    debt.sales.push({ sale, paid, balance, payments: salePayments })
    debt.totalOwed += balance
    byCustomer.set(key, debt)
  }

  const customers = [...byCustomer.values()].sort(
    (left, right) =>
      right.totalOwed - left.totalOwed ||
      left.customerName.localeCompare(right.customerName),
  )
  return {
    customers,
    totalOwed: customers.reduce(
      (total, customer) => total + customer.totalOwed,
      0,
    ),
  }
}
