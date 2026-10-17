import type { Batch, BatchItem, Sale } from '../../db'

export const SLOW_STOCK_DAYS = 14

export interface BatchStockSummary {
  totalQuantity: number
  remainingQuantity: number
  soldQuantity: number
  percentSold: number
}

export function getBatchStockSummary(
  items: readonly Pick<BatchItem, 'quantity' | 'quantityRemaining'>[],
): BatchStockSummary {
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0)
  const remainingQuantity = items.reduce(
    (sum, item) => sum + item.quantityRemaining,
    0,
  )
  const soldQuantity = totalQuantity - remainingQuantity
  return {
    totalQuantity,
    remainingQuantity,
    soldQuantity,
    percentSold: totalQuantity > 0 ? (soldQuantity / totalQuantity) * 100 : 0,
  }
}

export function isSlowStock(
  batch: Batch,
  sales: readonly Sale[],
  now = new Date(),
): boolean {
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - SLOW_STOCK_DAYS)
  return !sales.some(
    (sale) =>
      sale.batchId === batch.id && sale.date.getTime() >= cutoff.getTime(),
  )
}

export function calculateBatchProfitSoFar(
  items: readonly BatchItem[],
  sales: readonly Sale[],
): number {
  const itemsById = new Map(items.map((item) => [item.id, item]))
  return sales
    .filter((sale) => !sale.isDeleted)
    .reduce((profit, sale) => {
      const item = itemsById.get(sale.itemId)
      if (!item) return profit
      return profit + sale.total - sale.quantity * item.buyingPrice
    }, 0)
}
