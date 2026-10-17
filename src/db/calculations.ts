type ItemPrices = {
  buyingPrice?: number
  sellingPrice?: number
}
type StockItem = {
  quantityRemaining: number
  buyingPrice?: number
  sellingPrice?: number
}

function isValidPrice(price: number | undefined): price is number {
  return price !== undefined && Number.isFinite(price) && price >= 0
}

export function profitPerPiece(
  buyingPrice: number | undefined,
  sellingPrice: number | undefined,
): number | null {
  if (!isValidPrice(buyingPrice) || !isValidPrice(sellingPrice)) {
    return null
  }
  return sellingPrice - buyingPrice
}

export function marginPercent(
  buyingPrice: number | undefined,
  sellingPrice: number | undefined,
): number | null {
  const profit = profitPerPiece(buyingPrice, sellingPrice)
  if (profit === null || !isValidPrice(sellingPrice) || sellingPrice === 0) {
    return null
  }
  return (profit / sellingPrice) * 100
}

export function markupPercent(
  buyingPrice: number | undefined,
  sellingPrice: number | undefined,
): number | null {
  const profit = profitPerPiece(buyingPrice, sellingPrice)
  if (profit === null || !isValidPrice(buyingPrice) || buyingPrice === 0) {
    return null
  }
  return (profit / buyingPrice) * 100
}

export function batchProfit(
  items: readonly (ItemPrices & { quantity: number })[],
): number | null {
  let total = 0
  for (const item of items) {
    const profit = profitPerPiece(item.buyingPrice, item.sellingPrice)
    if (profit === null || !Number.isFinite(item.quantity)) {
      return null
    }
    total += profit * item.quantity
  }
  return total
}

export function stockValueAtBP(items: readonly StockItem[]): number | null {
  return getStockValue(items, 'buyingPrice')
}

export function stockValueAtSP(items: readonly StockItem[]): number | null {
  return getStockValue(items, 'sellingPrice')
}

function getStockValue(
  items: readonly StockItem[],
  priceKey: 'buyingPrice' | 'sellingPrice',
): number | null {
  let total = 0
  for (const item of items) {
    const price = item[priceKey]
    if (
      !isValidPrice(price) ||
      !Number.isFinite(item.quantityRemaining) ||
      item.quantityRemaining < 0
    ) {
      return null
    }
    total += item.quantityRemaining * price
  }
  return total
}
