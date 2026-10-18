import type {
  DeliveryQuantityUnit,
  IncomingDeliveryItem,
  PackingListColumn,
  PackingListColumnMapping,
} from '../../db'
import { parseCsv } from './packingListImport'

export type SpreadsheetCell =
  string | number | boolean | Date | null | undefined
export type SpreadsheetRow = readonly SpreadsheetCell[]

export interface DetectedHeader {
  rowIndex: number
  headers: string[]
  mapping: PackingListColumnMapping
}

export interface ParsedDeliveryRow extends Omit<
  IncomingDeliveryItem,
  'id' | 'deliveryId'
> {
  sourceRow: number
  errors: string[]
  warnings: string[]
}

export interface ParsedDeliverySheet {
  header: DetectedHeader
  reference?: string
  rows: ParsedDeliveryRow[]
  extraCosts: number
  fileTotal?: number
  calculatedTotal: number
  totalMatches: boolean | null
  containerNumber?: string
  sealNumber?: string
}

export function validateDeliveryRow(
  row: ParsedDeliveryRow,
  overrides: { name?: string; sellingPrice?: string } = {},
  quantityUnit: DeliveryQuantityUnit = 'piece',
): string[] {
  const errors = [...row.errors]
  const name = overrides.name ?? row.name
  const sellingText = overrides.sellingPrice ?? String(row.sellingPrice ?? '')
  const sellingPrice = sellingText.trim() === '' ? null : Number(sellingText)
  if (!name.trim() && !row.code) {
    errors.push('Enter an item name or code.')
  }
  if (sellingPrice === null || !Number.isFinite(sellingPrice)) {
    errors.push('Enter a selling price.')
  } else if (quantityUnit !== 'bale' && sellingPrice < row.buyingPrice) {
    errors.push('SP is below BP.')
  }
  return [...new Set(errors)]
}

const columnAliases: Record<PackingListColumn, string[]> = {
  name: [
    'name',
    'item',
    'itemname',
    'description',
    'descripion',
    'product',
    'productname',
    'jina',
    'maelezo',
    'bidhaa',
  ],
  category: ['category', 'type', 'kind', 'aina', 'kategoria'],
  quantity: [
    'quantity',
    'qty',
    'pieces',
    'pcs',
    'count',
    'bales',
    'bale',
    'idadi',
    'vipande',
  ],
  buyingPrice: [
    'bp',
    'buyingprice',
    'buyprice',
    'costperpiece',
    'cost',
    'gharama',
    'bei',
    'price',
  ],
  sellingPrice: [
    'sp',
    'sellingprice',
    'sellprice',
    'retailprice',
    'selling',
    'bei yakuza',
  ],
  marketPrice: ['marketprice', 'market', 'rpp', 'recommendedprice'],
  code: ['code', 'itemcode', 'productcode', 'sku', 'msimbo'],
  section: ['section', 'area', 'zone', 'sehemu'],
  amount: ['amount', 'lineamount', 'totalamount', 'jumla'],
}

function cellText(value: SpreadsheetCell): string {
  return value === null || value === undefined ? '' : String(value).trim()
}

export function normalizeSupplierCode(value: SpreadsheetCell): string {
  return cellText(value).toLocaleUpperCase()
}

function normalized(value: string): string {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '')
}

function parseAmount(value: SpreadsheetCell): number | null {
  const cleaned = cellText(value)
    .replace(/KES/gi, '')
    .replace(/,/g, '')
    .replace(/\s/g, '')
  if (!cleaned) return null
  const number = Number(cleaned)
  return Number.isFinite(number) ? number : null
}

function matchHeader(header: string, key: PackingListColumn): boolean {
  const candidate = normalized(header)
  return columnAliases[key].some((alias) => {
    const normalizedAlias = normalized(alias)
    return (
      candidate === normalizedAlias ||
      candidate.startsWith(normalizedAlias) ||
      candidate.endsWith(normalizedAlias)
    )
  })
}

export function suggestReceivingColumnMapping(
  headers: readonly string[],
): PackingListColumnMapping {
  const mapping: PackingListColumnMapping = {}
  const usedHeaders = new Set<string>()
  const priority: PackingListColumn[] = [
    'code',
    'name',
    'section',
    'category',
    'quantity',
    'sellingPrice',
    'buyingPrice',
    'marketPrice',
    'amount',
  ]
  for (const key of priority) {
    const header = headers.find(
      (candidate) => !usedHeaders.has(candidate) && matchHeader(candidate, key),
    )
    if (header !== undefined) {
      mapping[key] = header
      usedHeaders.add(header)
    }
  }
  return mapping
}

export function detectReceivingHeader(
  grid: readonly SpreadsheetRow[],
): DetectedHeader | null {
  let best: DetectedHeader | null = null
  let bestScore = 0
  for (let rowIndex = 0; rowIndex < Math.min(grid.length, 30); rowIndex += 1) {
    const headers = (grid[rowIndex] ?? []).map(cellText)
    const mapping = suggestReceivingColumnMapping(headers)
    const score =
      Number(Boolean(mapping.name || mapping.code)) * 2 +
      Number(Boolean(mapping.quantity)) * 2 +
      Number(Boolean(mapping.buyingPrice)) * 2 +
      Number(Boolean(mapping.category || mapping.section)) +
      Number(Boolean(mapping.amount || mapping.sellingPrice))
    if (
      score > bestScore &&
      Boolean(mapping.quantity) &&
      Boolean(mapping.buyingPrice) &&
      Boolean(mapping.name || mapping.code)
    ) {
      bestScore = score
      best = { rowIndex, headers, mapping }
    }
  }
  return best
}

export function parseCsvGrid(text: string): SpreadsheetRow[] {
  const parsed = parseCsv(text)
  return [parsed.headers, ...parsed.rows].map((row) =>
    row.map((cell) =>
      typeof cell === 'string' ||
      typeof cell === 'number' ||
      typeof cell === 'boolean' ||
      cell instanceof Date ||
      cell === null ||
      cell === undefined
        ? cell
        : String(cell),
    ),
  )
}

function findCell(
  row: SpreadsheetRow,
  headers: readonly string[],
  column: string | undefined,
): SpreadsheetCell {
  if (!column) return undefined
  return row[headers.indexOf(column)]
}

function rowIsTotal(row: SpreadsheetRow): boolean {
  return row.some((value) => /^(grand\s*)?total|^jumla$/i.test(cellText(value)))
}

function isSectionHeading(row: SpreadsheetRow): string | null {
  const textValues = row.map(cellText).filter(Boolean)
  if (textValues.length !== 1) return null
  const label = textValues[0]
  if (/^(grand\s*)?total|^jumla$/i.test(label)) return null
  return label
}

function footerValue(row: SpreadsheetRow, label: RegExp): string | undefined {
  const index = row.findIndex((cell) => label.test(cellText(cell)))
  if (index < 0) return undefined
  return (
    row
      .slice(index + 1)
      .map(cellText)
      .find(Boolean) || undefined
  )
}

function rememberedDescriptionKey(section: string, code: string): string {
  return `${section.trim().toLocaleLowerCase()}|${normalizeSupplierCode(code)}`
}

function findRememberedDescription(
  rememberedNames: Readonly<Record<string, string>>,
  section: string,
  code: string,
): string | undefined {
  const key = rememberedDescriptionKey(section, code)
  return (
    rememberedNames[key] ??
    Object.entries(rememberedNames).find(([candidate]) => {
      const [candidateSection, candidateCode] = candidate.split('|', 2)
      return (
        rememberedDescriptionKey(
          candidateSection ?? '',
          candidateCode ?? '',
        ) === key
      )
    })?.[1]
  )
}

export function parseReceivingSheet(
  grid: readonly SpreadsheetRow[],
  mappingOverride?: PackingListColumnMapping,
  rememberedNames: Readonly<Record<string, string>> = {},
): ParsedDeliverySheet | null {
  const header = detectReceivingHeader(grid)
  if (!header) return null
  const mapping = { ...header.mapping, ...mappingOverride }
  const dataRows = grid.slice(header.rowIndex + 1)
  const rows: ParsedDeliveryRow[] = []
  let section = 'Uncategorised'
  let extraCosts = 0
  let fileTotal: number | undefined
  let amountColumnFound = Boolean(mapping.amount)
  let containerNumber: string | undefined
  let sealNumber: string | undefined
  const reference = grid
    .slice(0, header.rowIndex)
    .flatMap((row) => row.map(cellText))
    .find((value) => value !== '')

  for (let index = 0; index < dataRows.length; index += 1) {
    const row = dataRows[index]
    const joined = row.map(cellText).join(' ').trim()
    containerNumber ??= footerValue(row, /container\s*(no|number)?\s*[:#]?/i)
    sealNumber ??= footerValue(row, /seal\s*(no|number)?\s*[:#]?/i)
    if (rowIsTotal(row)) {
      fileTotal =
        parseAmount(findCell(row, header.headers, mapping.amount)) ??
        parseAmount(row[row.length - 1]) ??
        fileTotal
      continue
    }
    if (/^container\s*(no|number)?|^seal\s*(no|number)?/i.test(joined)) {
      continue
    }
    const sectionHeading = isSectionHeading(row)
    if (sectionHeading) {
      section = sectionHeading
      continue
    }

    const code = normalizeSupplierCode(
      findCell(row, header.headers, mapping.code),
    )
    const nameValue = cellText(findCell(row, header.headers, mapping.name))
    const quantityText = cellText(
      findCell(row, header.headers, mapping.quantity),
    )
    const priceText = cellText(
      findCell(row, header.headers, mapping.buyingPrice),
    )
    const amount = parseAmount(findCell(row, header.headers, mapping.amount))
    if (mapping.amount && amount !== null) amountColumnFound = true
    const quantity = parseAmount(quantityText)
    const buyingPrice = parseAmount(priceText)
    const label = code || nameValue

    if (!quantityText && label && amount !== null) {
      if (/^addition|^extra\s*cost|^gharama\s*za\s*ziada/i.test(label)) {
        extraCosts += amount
      }
      continue
    }
    if (!quantityText && !priceText && !label) continue
    if (/^addition|^extra\s*cost/i.test(label) && !quantityText) {
      extraCosts += amount ?? 0
      continue
    }
    if (!label && quantity === null && buyingPrice === null) continue

    const errors: string[] = []
    if (quantity === null || quantity <= 0) {
      errors.push('Quantity must be a number above zero.')
    }
    if (buyingPrice === null || buyingPrice < 0) {
      errors.push('BP must be a number at or above zero.')
    }
    const rowSection =
      cellText(findCell(row, header.headers, mapping.section)) || section
    const rememberedName = code
      ? findRememberedDescription(rememberedNames, rowSection, code)
      : undefined
    const resolvedName = nameValue || rememberedName || code
    if (!resolvedName) errors.push('Add an item name or code.')

    const categoryValue = cellText(
      findCell(row, header.headers, mapping.category),
    )
    const sellingPrice = parseAmount(
      findCell(row, header.headers, mapping.sellingPrice),
    )
    rows.push({
      sourceRow: header.rowIndex + index + 2,
      ...(code ? { code } : {}),
      section: rowSection,
      name: resolvedName,
      hasDescription: Boolean(nameValue || rememberedName),
      category: categoryValue || rowSection,
      listedQuantity: quantity ?? 0,
      buyingPrice: buyingPrice ?? 0,
      ...(sellingPrice === null ? {} : { sellingPrice }),
      ...(amount === null ? {} : { listedAmount: amount }),
      errors,
      warnings: [],
    })
  }

  const identities = new Map<string, number>()
  for (const row of rows) {
    const identity = row.code
      ? `code|${rememberedDescriptionKey(row.section, row.code)}`
      : `name|${rememberedDescriptionKey(row.section, row.name)}`
    identities.set(identity, (identities.get(identity) ?? 0) + 1)
  }
  for (const row of rows) {
    const identity = row.code
      ? `code|${rememberedDescriptionKey(row.section, row.code)}`
      : `name|${rememberedDescriptionKey(row.section, row.name)}`
    if ((identities.get(identity) ?? 0) > 1) {
      row.warnings.push(
        row.code
          ? 'This code appears more than once in this section. Keep both rows or fix a code.'
          : 'This item name appears more than once in this section.',
      )
    }
  }

  const calculatedTotal =
    extraCosts +
    rows.reduce(
      (sum, row) =>
        sum + (row.listedAmount ?? row.listedQuantity * row.buyingPrice),
      0,
    )
  const totalMatches =
    fileTotal === undefined || !amountColumnFound
      ? null
      : Math.abs(calculatedTotal - fileTotal) < 0.01

  return {
    header,
    ...(reference ? { reference } : {}),
    rows,
    extraCosts,
    ...(fileTotal === undefined ? {} : { fileTotal }),
    calculatedTotal,
    totalMatches,
    ...(containerNumber ? { containerNumber } : {}),
    ...(sealNumber ? { sealNumber } : {}),
  }
}
