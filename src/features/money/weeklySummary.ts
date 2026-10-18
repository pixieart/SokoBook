import type { BatchItem, Expense, OwnerWithdrawal, Sale } from '../../db'

export interface DateRange {
  start: Date
  end: Date
}

export interface DailySales {
  date: Date
  total: number
}

export interface WeeklySummary {
  totalSales: number
  cashReceived: number
  creditSales: number
  costOfGoodsSold: number
  expenses: number
  profit: number
  withdrawals: number
  moneyLeftInBusiness: number
  dailySales: DailySales[]
}

function sameCalendarDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

export function getWeekToDateRange(now = new Date()): DateRange {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const daysSinceMonday = (start.getDay() + 6) % 7
  start.setDate(start.getDate() - daysSinceMonday)
  return { start, end: new Date(now) }
}

export function calculateWeeklySummary(input: {
  range: DateRange
  sales: readonly Sale[]
  items: readonly BatchItem[]
  expenses: readonly Expense[]
  withdrawals: readonly OwnerWithdrawal[]
}): WeeklySummary {
  const { range } = input
  const inRange = (date: Date) =>
    date.getTime() >= range.start.getTime() &&
    date.getTime() <= range.end.getTime()
  const sales = input.sales.filter(
    (sale) => !sale.isDeleted && inRange(sale.date),
  )
  const expenses = input.expenses.filter(
    (expense) => !expense.isDeleted && inRange(expense.date),
  )
  const withdrawals = input.withdrawals.filter(
    (withdrawal) => !withdrawal.isDeleted && inRange(withdrawal.date),
  )
  const buyingPrices = new Map(
    input.items.map((item) => [item.id, item.buyingPrice]),
  )
  const totalSales = sales.reduce((sum, sale) => sum + sale.total, 0)
  const cashReceived = sales
    .filter((sale) => sale.paymentMethod !== 'credit')
    .reduce((sum, sale) => sum + sale.total, 0)
  const creditSales = sales
    .filter((sale) => sale.paymentMethod === 'credit')
    .reduce((sum, sale) => sum + sale.total, 0)
  const costOfGoodsSold = sales.reduce(
    (sum, sale) =>
      sum +
      sale.quantity *
        (sale.buyingPriceAtSale ?? buyingPrices.get(sale.itemId) ?? 0),
    0,
  )
  const expenseTotal = expenses.reduce(
    (sum, expense) => sum + expense.amount,
    0,
  )
  const withdrawalTotal = withdrawals.reduce(
    (sum, withdrawal) => sum + withdrawal.amount,
    0,
  )
  const dailySales: DailySales[] = []
  const day = new Date(range.start)
  day.setHours(0, 0, 0, 0)
  const lastDay = new Date(range.end)
  lastDay.setHours(0, 0, 0, 0)
  while (day.getTime() <= lastDay.getTime()) {
    const date = new Date(day)
    dailySales.push({
      date,
      total: sales
        .filter((sale) => sameCalendarDay(sale.date, date))
        .reduce((sum, sale) => sum + sale.total, 0),
    })
    day.setDate(day.getDate() + 1)
  }
  const profit = totalSales - costOfGoodsSold - expenseTotal

  return {
    totalSales,
    cashReceived,
    creditSales,
    costOfGoodsSold,
    expenses: expenseTotal,
    profit,
    withdrawals: withdrawalTotal,
    moneyLeftInBusiness:
      cashReceived - costOfGoodsSold - expenseTotal - withdrawalTotal,
    dailySales,
  }
}
