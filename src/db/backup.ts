import type { SokoBookDatabase } from './database'

type SerializedValue =
  | null
  | string
  | number
  | boolean
  | SerializedValue[]
  | { [key: string]: SerializedValue }

interface BackupDocument {
  format: 'soko-book-backup'
  version: 1
  createdAt: string
  tables: Record<string, SerializedValue[]>
}

export interface ParsedBackup {
  tables: Record<string, Record<string, unknown>[]>
  counts: Record<string, number>
  createdAt: Date
}

const requiredFields: Record<string, string[]> = {
  batches: ['id', 'name', 'buyDate', 'notes', 'isDeleted'],
  batchItems: [
    'id',
    'batchId',
    'name',
    'category',
    'quantity',
    'quantityRemaining',
    'buyingPrice',
    'sellingPrice',
    'isDeleted',
  ],
  sales: [
    'id',
    'date',
    'batchId',
    'itemId',
    'quantity',
    'listPrice',
    'buyingPriceAtSale',
    'categoryAtSale',
    'unitPrice',
    'total',
    'paymentMethod',
    'note',
    'isDeleted',
  ],
  expenses: ['id', 'date', 'category', 'amount', 'note', 'isDeleted'],
  ownerWithdrawals: ['id', 'date', 'amount', 'note', 'isDeleted'],
  settings: ['id', 'language', 'isDeleted'],
  packingListPhotos: ['id', 'batchId', 'filename', 'image', 'createdAt'],
  packingListFiles: [
    'id',
    'batchId',
    'filename',
    'mimeType',
    'size',
    'rowsImported',
    'data',
    'createdAt',
  ],
  packingListMappings: ['id', 'mapping'],
  incomingDeliveries: [
    'id',
    'supplier',
    'supplierKey',
    'reference',
    'date',
    'quantityUnit',
    'extraCosts',
    'fileName',
    'originalFile',
    'fingerprint',
    'duplicateImport',
    'status',
    'isDeleted',
  ],
  incomingDeliveryItems: [
    'id',
    'deliveryId',
    'section',
    'name',
    'category',
    'listedQuantity',
    'buyingPrice',
  ],
  supplierImportPreferences: [
    'id',
    'supplierKey',
    'supplier',
    'mapping',
    'itemNames',
  ],
  restockOrders: ['id', 'itemId', 'suggestedQuantity', 'status', 'orderedAt'],
  debtPayments: ['id', 'saleId', 'date', 'amount', 'note', 'isDeleted'],
  stock: ['id'],
  money: ['id'],
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function serialize(value: unknown): Promise<SerializedValue> {
  if (value instanceof Date) {
    return { $sokoBookType: 'date', value: value.toISOString() }
  }
  if (value instanceof Blob) {
    const bytes = new Uint8Array(await value.arrayBuffer())
    let binary = ''
    for (let index = 0; index < bytes.length; index += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
    }
    return {
      $sokoBookType: 'blob',
      type: value.type,
      value: btoa(binary),
    }
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map(serialize))
  }
  if (isObject(value)) {
    const entries = await Promise.all(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(async ([key, entry]) => [key, await serialize(entry)] as const),
    )
    return Object.fromEntries(entries)
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value
  }
  throw new Error('This record contains data that cannot be backed up.')
}

function deserialize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(deserialize)
  if (!isObject(value)) return value
  if (value.$sokoBookType === 'date') {
    if (typeof value.value !== 'string') {
      throw new Error('Backup has an invalid date value.')
    }
    const date = new Date(value.value)
    if (!Number.isFinite(date.getTime())) {
      throw new Error('Backup has an invalid date value.')
    }
    return date
  }
  if (value.$sokoBookType === 'blob') {
    if (typeof value.value !== 'string' || typeof value.type !== 'string') {
      throw new Error('Backup has an invalid file attachment.')
    }
    try {
      return new Blob(
        [Uint8Array.from(atob(value.value), (byte) => byte.charCodeAt(0))],
        {
          type: value.type,
        },
      )
    } catch {
      throw new Error('Backup has an invalid file attachment.')
    }
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, deserialize(entry)]),
  )
}

export async function createBackup(
  database: SokoBookDatabase,
): Promise<BackupDocument> {
  const tables: Record<string, SerializedValue[]> = {}
  for (const table of database.tables) {
    const records: unknown[] = await table.toArray()
    tables[table.name] = await Promise.all(records.map(serialize))
  }
  return {
    format: 'soko-book-backup',
    version: 1,
    createdAt: new Date().toISOString(),
    tables,
  }
}

export async function parseBackup(text: string): Promise<ParsedBackup> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('This file is not a valid Soko Book backup.')
  }
  if (
    !isObject(parsed) ||
    parsed.format !== 'soko-book-backup' ||
    parsed.version !== 1 ||
    typeof parsed.createdAt !== 'string' ||
    !isObject(parsed.tables)
  ) {
    throw new Error('This file is not a supported Soko Book backup.')
  }
  const createdAt = new Date(parsed.createdAt)
  if (!Number.isFinite(createdAt.getTime())) {
    throw new Error('The backup date is not valid.')
  }

  const expectedTables = Object.keys(requiredFields).sort()
  const actualTables = Object.keys(parsed.tables).sort()
  if (JSON.stringify(actualTables) !== JSON.stringify(expectedTables)) {
    throw new Error(
      'This backup is missing data types or was made with a different app version.',
    )
  }

  const tables: Record<string, Record<string, unknown>[]> = {}
  const counts: Record<string, number> = {}
  for (const tableName of expectedTables) {
    const rows = parsed.tables[tableName]
    if (!Array.isArray(rows)) {
      throw new Error(`Backup table ${tableName} is not a list.`)
    }
    const decoded = rows.map((row, index) => {
      const record = deserialize(row)
      if (!isObject(record)) {
        throw new Error(`Backup ${tableName} row ${index + 1} is not a record.`)
      }
      for (const field of requiredFields[tableName]) {
        if (!Object.hasOwn(record, field)) {
          throw new Error(
            `Backup ${tableName} row ${index + 1} is missing ${field}.`,
          )
        }
      }
      if (!(
        (typeof record.id === 'number' && Number.isSafeInteger(record.id)) ||
        (typeof record.id === 'string' && record.id.length > 0)
      )) {
        throw new Error(`Backup ${tableName} has an invalid record ID.`)
      }
      return record
    })
    const uniqueIds = new Set(decoded.map((record) => record.id))
    if (uniqueIds.size !== decoded.length) {
      throw new Error(`Backup ${tableName} contains duplicate record IDs.`)
    }
    tables[tableName] = decoded
    counts[tableName] = decoded.length
  }
  return { tables, counts, createdAt }
}

export async function restoreBackup(
  database: SokoBookDatabase,
  backup: ParsedBackup,
): Promise<void> {
  const tables = database.tables
  await database.transaction('rw', tables, async () => {
    for (const table of tables) await table.clear()
    for (const table of tables) {
      const records = backup.tables[table.name]
      if (records.length > 0) await table.bulkAdd(records)
    }
  })
}

export async function clearAllData(database: SokoBookDatabase): Promise<void> {
  const tables = database.tables
  await database.transaction('rw', tables, async () => {
    for (const table of tables) await table.clear()
  })
}

export async function createCsvExport(
  database: SokoBookDatabase,
): Promise<string> {
  const backup = await createBackup(database)
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`
  const lines = [['Table', 'Record ID', 'Record data'].map(escape).join(',')]
  for (const [tableName, records] of Object.entries(backup.tables)) {
    if (records.length === 0) {
      lines.push([tableName, '', '[]'].map(escape).join(','))
      continue
    }
    for (const record of records) {
      const id =
        isObject(record) &&
        (typeof record.id === 'string' || typeof record.id === 'number')
          ? String(record.id)
          : ''
      lines.push([tableName, id, JSON.stringify(record)].map(escape).join(','))
    }
  }
  return `\uFEFF${lines.join('\r\n')}`
}
