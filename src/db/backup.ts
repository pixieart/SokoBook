import type { SokoBookDatabase } from './database'
import {
  isEncryptedTable,
  readTable,
  sealingProblem,
  sealRecord,
} from './backupSealing'
import { isProtected } from './protectedDatabase'

type SerializedValue =
  | null
  | string
  | number
  | boolean
  | SerializedValue[]
  | { [key: string]: SerializedValue }

interface BackupDocument {
  format: 'soko-book-backup'
  version: 2
  createdAt: string
  tables: Record<string, SerializedValue[]>
  /**
   * Digest of the serialised tables. A backup is the file a trader keeps for a
   * lost phone, often on a USB stick or sent over WhatsApp; this is what stops
   * a half-written or edited file restoring as if it were whole.
   */
  checksum: string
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
      $sokoBookType:
        typeof File !== 'undefined' && value instanceof File ? 'file' : 'blob',
      type: value.type,
      ...(typeof File !== 'undefined' && value instanceof File
        ? { name: value.name, lastModified: value.lastModified }
        : {}),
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
  if (value.$sokoBookType === 'blob' || value.$sokoBookType === 'file') {
    if (typeof value.value !== 'string' || typeof value.type !== 'string') {
      throw new Error('Backup has an invalid file attachment.')
    }
    try {
      const bytes = Uint8Array.from(atob(value.value), (byte) =>
        byte.charCodeAt(0),
      )
      if (
        value.$sokoBookType === 'file' &&
        typeof value.name === 'string' &&
        typeof value.lastModified === 'number' &&
        typeof File !== 'undefined'
      ) {
        return new File([bytes], value.name, {
          type: value.type,
          lastModified: value.lastModified,
        })
      }
      return new Blob([bytes], { type: value.type })
    } catch (cause) {
      throw new Error('Backup has an invalid file attachment.', { cause })
    }
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, deserialize(entry)]),
  )
}

async function digestTables(tables: Record<string, SerializedValue[]>) {
  const encoded = new TextEncoder().encode(JSON.stringify(tables))
  const hash = await globalThis.crypto.subtle.digest('SHA-256', encoded)
  let binary = ''
  for (const byte of new Uint8Array(hash)) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

/**
 * Write a backup file.
 *
 * When the shop is encrypted, `dataKey` unwraps each row so the file holds the
 * trader's records, not ciphertext: the file is the thing they keep for a
 * phone that is lost, and a file full of `{ id, cipher }` cannot be read by
 * the restore path, an account recovery, or a person. The file stays a file the
 * trader chose to save; the database beside it is what encryption protects.
 */
export async function createBackup(
  database: SokoBookDatabase,
  dataKey?: CryptoKey,
): Promise<BackupDocument> {
  if (isProtected(database) && !dataKey) {
    throw new Error('Open the recovery key before exporting this phone’s data.')
  }
  const tables: Record<string, SerializedValue[]> = {}
  for (const table of database.tables) {
    const records = dataKey
      ? await readTable(database, table.name, dataKey)
      : await table.toArray()
    tables[table.name] = await Promise.all(
      records.map((record) => serialize(record)),
    )
  }
  return {
    format: 'soko-book-backup',
    version: 2,
    createdAt: new Date().toISOString(),
    tables,
    checksum: await digestTables(tables),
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
    (parsed.version !== 1 && parsed.version !== 2) ||
    typeof parsed.createdAt !== 'string' ||
    !isObject(parsed.tables) ||
    (parsed.version === 2 && typeof parsed.checksum !== 'string')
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

  // The digest is checked last, on the decoded records, so a damaged file gets
  // the specific "missing field" message above when it has one, and the
  // checksum message when it is merely edited.
  if (
    parsed.version === 2 &&
    (await digestTables(parsed.tables as Record<string, SerializedValue[]>)) !==
      parsed.checksum
  ) {
    throw new Error(
      'This backup has changed or is damaged. Restoring it could lose records, so it was not opened.',
    )
  }

  return { tables, counts, createdAt }
}

export async function restoreBackup(
  database: SokoBookDatabase,
  backup: ParsedBackup,
  dataKey?: CryptoKey,
): Promise<void> {
  if (isProtected(database) && !dataKey) {
    throw new Error('Open the recovery key before restoring this phone’s data.')
  }
  const tables = database.tables
  // Seal before touching the database: a row that cannot be sealed must not
  // leave the shop cleared and half refilled.
  const prepared: Record<string, Record<string, unknown>[]> = {}
  for (const table of tables) {
    // A typed table dropped from the file restores as empty rather than
    // keeping whatever was there; a legacy table keeps its existing rows by
    // being skipped entirely.
    if (backup.tables[table.name] === undefined) continue
    const records = backup.tables[table.name]
    if (!dataKey || !isEncryptedTable(table.name)) {
      prepared[table.name] = records
      continue
    }
    const sealed: unknown[] = []
    for (let index = 0; index < records.length; index += 1) {
      const record = records[index]
      const problem = sealingProblem(record)
      if (problem) {
        throw new Error(
          `This backup has a problem in ${table.name} row ${index + 1}: ${problem}`,
        )
      }
      try {
        sealed.push(await sealRecord(record, dataKey))
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : 'The record could not be read.'
        throw new Error(
          `This backup has a problem in ${table.name} row ${index + 1}: ${message}`,
          { cause },
        )
      }
    }
    prepared[table.name] = sealed as Record<string, unknown>[]
  }
  await database.transaction('rw', tables, async () => {
    for (const table of tables) await table.clear()
    for (const table of tables) {
      const records = prepared[table.name]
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
  dataKey?: CryptoKey,
): Promise<string> {
  const backup = await createBackup(database, dataKey)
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
