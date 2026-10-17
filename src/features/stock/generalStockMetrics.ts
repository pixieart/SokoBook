import { stockValueAtBP, stockValueAtSP, type BatchItem } from '../../db'
import { SLOW_STOCK_DAYS } from './stockMetrics'

export type GeneralStockFilter = 'all' | 'low' | 'slow'
type GeneralStockValueItem = Pick<BatchItem, 'quantityRemaining'> &
  Partial<Pick<BatchItem, 'buyingPrice' | 'sellingPrice'>>

export function isLowStock(
  item: Pick<BatchItem, 'quantityRemaining' | 'restockLevel'>,
): boolean {
  return (
    item.restockLevel !== undefined &&
    item.quantityRemaining <= item.restockLevel
  )
}

export function isItemSlowMoving(
  lastSoldAt: Date | null,
  now = new Date(),
): boolean {
  if (!lastSoldAt) return true
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - SLOW_STOCK_DAYS)
  return lastSoldAt.getTime() <= cutoff.getTime()
}

export function matchesGeneralStockFilter(
  filter: GeneralStockFilter,
  item: Pick<BatchItem, 'quantityRemaining' | 'restockLevel'>,
  lastSoldAt: Date | null,
  now = new Date(),
): boolean {
  switch (filter) {
    case 'low':
      return isLowStock(item)
    case 'slow':
      return isItemSlowMoving(lastSoldAt, now)
    default:
      return true
  }
}

export function calculateGeneralStockTotals(
  items: readonly GeneralStockValueItem[],
): {
  valueAtBP: number | null
  valueAtSP: number | null
  expectedProfit: number | null
} {
  const valueAtBP = stockValueAtBP(items)
  const valueAtSP = stockValueAtSP(items)
  return {
    valueAtBP,
    valueAtSP,
    expectedProfit:
      valueAtBP === null || valueAtSP === null ? null : valueAtSP - valueAtBP,
  }
}
