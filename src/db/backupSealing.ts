import type { SokoBookDatabase } from './database'
import {
  encryptValue,
  isSealedRecord,
  readRecord,
  sessionCache,
  type EncryptedDocument,
} from './dataVault'

/*
 * Sealing for backup and restore.
 *
 * Backups are the one place that touches whole tables directly rather than
 * going through the repositories, so they are the one place that must know how
 * a sealed row is shaped. Everything here is a plain function: no Dexie hooks,
 * no object identity, no cache.
 *
 * The row on disk is `{ id, cipher }`. `id` stays plaintext because primary
 * keys cannot be encrypted and this app looks records up by id.
 */

/** Tables kept readable without the account key (see protectedDatabase.ts). */
const NEVER_ENCRYPTED = new Set(['settings'])

export const isSealedRow = isSealedRecord

/**
 * Why this record cannot be sealed, or null if it can.
 *
 * A sealed row keeps its id outside the ciphertext, so a record without one
 * would be stored under the wrong key. Backups are hand-editable text files,
 * so this is checked before a restore touches anything.
 */
export function sealingProblem(record: Row): string | null {
  const id = record.id
  if (typeof id === 'number' && Number.isSafeInteger(id)) return null
  if (typeof id === 'string' && id.length > 0) return null
  return 'Record has no usable id and cannot be sealed.'
}

/** Whether this table's rows are stored as ciphertext. */
export function isEncryptedTable(tableName: string): boolean {
  return !NEVER_ENCRYPTED.has(tableName)
}

type Row = Record<string, unknown>

/**
 * Read one stored row as the record the app talks about.
 *
 * A plaintext row is returned untouched, so a database that has not been
 * migrated yet still backs up correctly. Decrypting a row that will not open
 * is a hard error: exporting a record as `{ id, cipher }` would produce a
 * backup that cannot be restored.
 */
export async function readRow<T>(row: T, dataKey: CryptoKey): Promise<Row> {
  return readRecord(row as Row, dataKey, sessionCache(dataKey))
}

/** Read every row of a table as plaintext records. */
export async function readTable(
  database: SokoBookDatabase,
  tableName: string,
  dataKey: CryptoKey,
): Promise<Row[]> {
  if (!isEncryptedTable(tableName)) {
    return (await database.table(tableName).toArray()) as Row[]
  }
  // Always read the stored bytes, never through the hook layer: a reading hook
  // may already have replaced a row with its plaintext, and this function has
  // to behave the same whether or not hooks are installed.
  const rows = (await database
    .table(tableName)
    .toCollection()
    .raw()
    .toArray()) as unknown[]
  const cache = sessionCache(dataKey)
  const out: Row[] = []
  for (const row of rows) {
    out.push(await readRecord(row as Row, dataKey, cache))
  }
  return out
}

/**
 * Turn a record into the row that is stored for it: `{ id, cipher }`.
 *
 * `id` is dropped from the encrypted payload and kept beside it, so the two
 * can never disagree after a restore that renumbers nothing.
 */
export async function sealRecord(
  record: Row,
  dataKey: CryptoKey,
): Promise<EncryptedDocument> {
  const problem = sealingProblem(record)
  if (problem) throw new Error(problem)
  const { id, ...rest } = record
  const plain = { ...rest }
  const cipher = await encryptValue(plain, dataKey)
  sessionCache(dataKey).set(cipher, plain)
  return {
    id: id as number | string,
    cipher,
  }
}

/**
 * Seal every row already in the database. Used when encryption is switched on
 * for a shop that was written before it existed.
 */
export async function sealExistingRows(
  database: SokoBookDatabase,
  dataKey: CryptoKey,
): Promise<void> {
  // Read and seal everything *before* opening the write transaction. Dexie
  // commits a transaction that goes idle while it waits on a Promise it cannot
  // see (AES-GCM), and any write after that await would land outside it.
  const sealedByTable = new Map<string, EncryptedDocument[]>()
  for (const table of database.tables) {
    if (!isEncryptedTable(table.name)) continue
    const rows = (await table.toCollection().raw().toArray()) as Row[]
    const sealed: EncryptedDocument[] = []
    for (const row of rows) {
      if (isSealedRow(row)) {
        sealed.push(row)
      } else {
        sealed.push(await sealRecord(row, dataKey))
      }
    }
    sealedByTable.set(table.name, sealed)
  }

  await database.transaction('rw', database.tables, async () => {
    for (const table of database.tables) {
      const sealed = sealedByTable.get(table.name)
      if (!sealed) continue
      // `bulkPut` issues its request synchronously, so nothing here waits on a
      // Promise once the transaction is open. It also rewrites rows that were
      // already sealed, which is harmless and keeps this idempotent.
      await table.bulkPut(sealed as unknown as Row[])
    }
  })
}
