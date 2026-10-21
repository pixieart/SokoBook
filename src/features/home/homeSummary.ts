import type { Batch, BatchItem, Sale } from '../../db'
import { isSlowStock } from '../stock/stockMetrics'
import {
  calculateWeeklySummary,
  getWeekToDateRange,
} from '../money/weeklySummary'

/** Items at or below this many left are called out as running low. */
export const LOW_STOCK_THRESHOLD = 3

export interface TodaySummary {
  salesTotal: number
  profit: number
  salesCount: number
}

export interface StockSummary {
  itemsRemaining: number
  costValue: number
  slowBatchCount: number
}

export interface LowStockItem {
  id: number
  name: string
  remaining: number
}

export interface WeekSummary {
  sales: number
  profit: number
}

export interface HomeSummary {
  today: TodaySummary
  stock: StockSummary
  lowStock: LowStockItem[]
  week: WeekSummary
}

export function isSameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

export function summarizeToday(
  sales: readonly Sale[],
  now = new Date(),
): TodaySummary {
  const todaysSales = sales.filter(
    (sale) => !sale.isDeleted && isSameDay(sale.date, now),
  )
  // Profit uses the buying price captured at sale time, so changing an item's
  // price later does not rewrite history.
  const profit = todaysSales.reduce(
    (sum, sale) => sum + sale.total - sale.quantity * sale.buyingPriceAtSale,
    0,
  )
  return {
    salesTotal: todaysSales.reduce((sum, sale) => sum + sale.total, 0),
    profit,
    salesCount: todaysSales.length,
  }
}

export function summarizeStock(
  batches: readonly Batch[],
  items: readonly BatchItem[],
  sales: readonly Sale[],
  now = new Date(),
): StockSummary {
  const liveItems = items.filter((item) => !item.isDeleted)
  return {
    itemsRemaining: liveItems.reduce(
      (sum, item) => sum + item.quantityRemaining,
      0,
    ),
    costValue: liveItems.reduce(
      (sum, item) => sum + item.quantityRemaining * item.buyingPrice,
      0,
    ),
    slowBatchCount: batches.filter((batch) =>
      isSlowStock(
        batch,
        sales.filter((sale) => !sale.isDeleted),
        now,
      ),
    ).length,
  }
}

export function findLowStock(
  items: readonly BatchItem[],
  threshold = LOW_STOCK_THRESHOLD,
): LowStockItem[] {
  return items
    .filter(
      (item) =>
        !item.isDeleted &&
        item.quantityRemaining > 0 &&
        item.quantityRemaining <= threshold,
    )
    .map((item) => ({
      id: item.id,
      name: item.name || item.code || String(item.id),
      remaining: item.quantityRemaining,
    }))
    .sort((left, right) => left.remaining - right.remaining)
}

export function summarizeWeek(
  sales: readonly Sale[],
  items: readonly BatchItem[],
  now = new Date(),
): WeekSummary {
  const summary = calculateWeeklySummary({
    range: getWeekToDateRange(now),
    sales,
    items,
    expenses: [],
    withdrawals: [],
  })
  return { sales: summary.totalSales, profit: summary.profit }
}

export function buildHomeSummary(
  batches: readonly Batch[],
  items: readonly BatchItem[],
  sales: readonly Sale[],
  now = new Date(),
): HomeSummary {
  return {
    today: summarizeToday(sales, now),
    stock: summarizeStock(batches, items, sales, now),
    lowStock: findLowStock(items),
    week: summarizeWeek(sales, items, now),
  }
}
