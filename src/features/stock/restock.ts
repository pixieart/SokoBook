import type { BatchItem, RestockOrder, Sale } from '../../db'

export interface RestockSuggestion {
  item: BatchItem
  soldInLast30Days: number
  suggestedQuantity: number
  order?: RestockOrder
}

export function getRestockSuggestions(
  items: readonly BatchItem[],
  sales: readonly Sale[],
  orders: readonly RestockOrder[],
  now = new Date(),
): RestockSuggestion[] {
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - 30)
  const soldByItem = new Map<number, number>()
  for (const sale of sales) {
    if (sale.isDeleted || sale.date < cutoff || sale.date > now) {
      continue
    }
    soldByItem.set(
      sale.itemId,
      (soldByItem.get(sale.itemId) ?? 0) + sale.quantity,
    )
  }
  return items
    .filter(
      (item) =>
        !item.isDeleted &&
        item.restockLevel !== undefined &&
        item.quantityRemaining <= item.restockLevel,
    )
    .map((item) => {
      const soldInLast30Days = soldByItem.get(item.id) ?? 0
      const order = orders
        .filter((candidate) => candidate.itemId === item.id)
        .sort(
          (left, right) => right.orderedAt.getTime() - left.orderedAt.getTime(),
        )[0]
      return {
        item,
        soldInLast30Days,
        suggestedQuantity: Math.max(
          1,
          Math.ceil(soldInLast30Days - item.quantityRemaining),
        ),
        ...(order ? { order } : {}),
      }
    })
    .sort(
      (left, right) =>
        left.item.quantityRemaining - right.item.quantityRemaining ||
        right.soldInLast30Days - left.soldInLast30Days,
    )
}

export function getFastAndSlowMovers(
  items: readonly BatchItem[],
  sales: readonly Sale[],
  now = new Date(),
): { fast: BatchItem[]; slow: BatchItem[] } {
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - 30)
  const quantities = new Map<number, number>()
  for (const sale of sales) {
    if (!sale.isDeleted && sale.date >= cutoff && sale.date <= now) {
      quantities.set(
        sale.itemId,
        (quantities.get(sale.itemId) ?? 0) + sale.quantity,
      )
    }
  }
  const ranked = items
    .filter((item) => !item.isDeleted)
    .map((item) => ({ item, sold: quantities.get(item.id) ?? 0 }))
  const fast = [...ranked]
    .sort(
      (left, right) =>
        right.sold - left.sold ||
        right.item.quantityRemaining - left.item.quantityRemaining,
    )
    .slice(0, 5)
    .filter((entry) => entry.sold > 0)
    .map((entry) => entry.item)
  const slow = [...ranked]
    .sort(
      (left, right) =>
        left.sold - right.sold ||
        left.item.quantityRemaining - right.item.quantityRemaining,
    )
    .slice(0, 5)
    .map((entry) => entry.item)
  return { fast, slow }
}
