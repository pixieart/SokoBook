import type {
  BatchItemInput,
  PackingListColumn,
  PackingListColumnMapping,
} from '../../db'

export const packingListColumns: {
  key: PackingListColumn
  label: string
  required: boolean
}[] = [
  { key: 'code', label: 'Item code', required: false },
  { key: 'name', label: 'Item name', required: false },
  { key: 'category', label: 'Category', required: true },
  { key: 'quantity', label: 'Quantity', required: true },
  { key: 'buyingPrice', label: 'Buying price (BP)', required: true },
  { key: 'sellingPrice', label: 'Selling price (SP)', required: true },
  { key: 'marketPrice', label: 'Market price', required: false },
]

export function createPackingListTemplateCsv(): string {
  return [
    'Name,Category,Quantity,BP,SP,Market Price',
    '"Men jeans",Jeans,12,900,1500,1800',
    '"Women jeans",Jeans,8,1100,1800,2000',
  ].join('\r\n')
}

export interface PackingListPreviewRow {
  rowNumber: number
  item: BatchItemInput | null
  errors: string[]
}

/**
 * A wholesaler may quote a whole-bale price and a piece count rather than a
 * per-piece price. Dividing by quantity converts it, rounding UP so the stored
 * cost never understates what the trader actually paid.
 */
export function perPiecePrice(totalForBale: number, quantity: number): number {
  if (!Number.isFinite(totalForBale) || !Number.isFinite(quantity)) {
    return Number.NaN
  }
  if (quantity <= 0) {
    return Number.NaN
  }
  // Guard against a non-integer result being stored as a fractional shilling.
  return Math.ceil(totalForBale / quantity - 1e-9)
}

function normalizeHeader(header: string): string {
  return header.toLocaleLowerCase().replace(/[^a-z0-9]/g, '')
}

const headerAliases: Partial<Record<PackingListColumn, string[]>> = {
  code: ['code', 'itemcode', 'productcode', 'sku', 'msimbo', 'ref'],
  name: ['name', 'item', 'itemname', 'description', 'product', 'productname'],
  category: ['category', 'type', 'kind', 'section'],
  quantity: ['quantity', 'qty', 'pieces', 'pcs', 'count'],
  buyingPrice: ['bp', 'buyingprice', 'buyprice', 'costperpiece', 'cost'],
  sellingPrice: ['sp', 'sellingprice', 'sellprice', 'retailprice', 'price'],
  marketPrice: ['marketprice', 'market', 'rpp', 'recommendedprice'],
}

export function suggestColumnMapping(
  headers: readonly string[],
): PackingListColumnMapping {
  const mapping: PackingListColumnMapping = {}
  const usedHeaders = new Set<string>()

  for (const { key } of packingListColumns) {
    const alias = headerAliases[key] ?? []
    const header = headers.find((candidate) => {
      const normalized = normalizeHeader(candidate)
      return (
        !usedHeaders.has(candidate) &&
        alias.some(
          (knownHeader) =>
            normalized === knownHeader ||
            normalized.startsWith(knownHeader) ||
            normalized.endsWith(knownHeader),
        )
      )
    })
    if (header !== undefined) {
      mapping[key] = header
      usedHeaders.add(header)
    }
  }
  return mapping
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) {
    return ''
  }
  return String(value).trim()
}

function parseNumber(value: unknown): number | null {
  const normalized = cellText(value)
    .replace(/KES/gi, '')
    .replace(/,/g, '')
    .replace(/\s/g, '')
  if (!normalized) {
    return null
  }
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

export function validatePackingListRows(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
  mapping: PackingListColumnMapping,
  pricesArePerBale = false,
): PackingListPreviewRow[] {
  const rowsByHeader = rows.map((row) =>
    Object.fromEntries(headers.map((header, index) => [header, row[index]])),
  )

  // Codes identify an item, so a repeat within one file is almost always a
  // mistake that would create two stock lines for the same thing.
  const seenCodes = new Map<string, number>()
  rowsByHeader.forEach((row) => {
    const code = cellText(mapping.code ? row[mapping.code] : '')
      .replace(/\s+/g, '')
      .toLocaleUpperCase()
    if (code) seenCodes.set(code, (seenCodes.get(code) ?? 0) + 1)
  })

  return rowsByHeader.map((row, index) => {
    const errors: string[] = []
    const code = cellText(mapping.code ? row[mapping.code] : '')
      .replace(/\s+/g, '')
      .toLocaleUpperCase()
    const name = cellText(mapping.name ? row[mapping.name] : '')
    const category = cellText(mapping.category ? row[mapping.category] : '')
    const quantityText = mapping.quantity ? row[mapping.quantity] : ''
    const buyingPriceText = mapping.buyingPrice ? row[mapping.buyingPrice] : ''
    const sellingPriceText = mapping.sellingPrice
      ? row[mapping.sellingPrice]
      : ''
    const marketPriceText = mapping.marketPrice ? row[mapping.marketPrice] : ''
    const quantity = parseNumber(quantityText)
    const rawBuyingPrice = parseNumber(buyingPriceText)
    const rawSellingPrice = parseNumber(sellingPriceText)
    const rawMarketPrice =
      cellText(marketPriceText) === ''
        ? undefined
        : parseNumber(marketPriceText)

    // When the sheet quotes bale totals, convert to a per-piece cost before
    // any validation, so "SP below BP" is judged on comparable values.
    const canDivide = pricesArePerBale && quantity !== null && quantity > 0
    const buyingPrice =
      rawBuyingPrice === null
        ? null
        : canDivide
          ? perPiecePrice(rawBuyingPrice, quantity as number)
          : rawBuyingPrice
    const sellingPrice =
      rawSellingPrice === null
        ? null
        : canDivide
          ? perPiecePrice(rawSellingPrice, quantity as number)
          : rawSellingPrice
    const marketPrice =
      rawMarketPrice === undefined || rawMarketPrice === null
        ? rawMarketPrice
        : canDivide
          ? perPiecePrice(rawMarketPrice, quantity as number)
          : rawMarketPrice

    if (!name && !code) {
      errors.push('Add an item code or name.')
    }
    if (code && (seenCodes.get(code) ?? 0) > 1) {
      errors.push('This item code appears twice in the file.')
    }
    if (!category) {
      errors.push('Add a category.')
    }
    if (!cellText(buyingPriceText) || !cellText(sellingPriceText)) {
      errors.push('Add both BP and SP.')
    } else if (buyingPrice === null || sellingPrice === null) {
      errors.push('BP and SP must be numbers.')
    }
    if (quantity === null || quantity <= 0) {
      errors.push('Quantity must be a number above zero.')
    }
    if (
      marketPriceText !== undefined &&
      cellText(marketPriceText) !== '' &&
      marketPrice === null
    ) {
      errors.push('Market price must be a number.')
    }
    if (
      buyingPrice !== null &&
      sellingPrice !== null &&
      (buyingPrice < 0 || sellingPrice < 0)
    ) {
      errors.push('BP and SP cannot be below zero.')
    }
    if (marketPrice !== null && marketPrice !== undefined && marketPrice < 0) {
      errors.push('Market price cannot be below zero.')
    }
    if (
      buyingPrice !== null &&
      sellingPrice !== null &&
      sellingPrice < buyingPrice
    ) {
      errors.push('SP is below BP.')
    }

    if (
      errors.length > 0 ||
      quantity === null ||
      buyingPrice === null ||
      sellingPrice === null
    ) {
      return { rowNumber: index + 2, item: null, errors }
    }

    return {
      rowNumber: index + 2,
      item: {
        ...(code ? { code } : {}),
        name,
        category,
        quantity,
        buyingPrice,
        sellingPrice,
        ...(marketPrice === undefined || marketPrice === null
          ? {}
          : { marketPrice }),
      },
      errors,
    }
  })
}

export function parseCsv(text: string): {
  headers: string[]
  rows: unknown[][]
} {
  const records: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.replace(/^\uFEFF/, '')

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        cell += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (!quoted && (character === ',' || character === '\t')) {
      row.push(cell)
      cell = ''
    } else if (!quoted && (character === '\n' || character === '\r')) {
      row.push(cell)
      if (row.some((value) => value.trim() !== '')) {
        records.push(row)
      }
      row = []
      cell = ''
      if (character === '\r' && source[index + 1] === '\n') {
        index += 1
      }
    } else {
      cell += character
    }
  }

  row.push(cell)
  if (row.some((value) => value.trim() !== '')) {
    records.push(row)
  }
  const [rawHeaders = [], ...rows] = records
  const headers = rawHeaders.map((header) => header.trim())
  return { headers, rows }
}
