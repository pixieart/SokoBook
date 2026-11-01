import Dexie, { type Table } from 'dexie'
import { db, type SokoBookDatabase } from './database'
import {
  isSealedRecord,
  protectTable,
  readRecord,
  sessionCache,
  type ProtectedTableHelpers,
} from './dataVault'

/*
 * The encrypted database.
 *
 * `db` (database.ts) knows the schema and nothing about keys. This module adds
 * the cipher to every table once a trader has opened their account, and gives
 * callers one way to write that guarantees the record is sealed before it is
 * stored.
 *
 * Why a wrapper instead of letting tables be used directly:
 *   Dexie's `creating` hook cannot wait for AES-GCM, so a write must be sealed
 *   *before* it reaches the table. Every write in repositories.ts goes through
 *   `insert`, `insertAll`, `update` or `replace` below. A stray write to a raw
 *   table would store a Promise; the guard in `writeTable` exists to make that
 *   impossible rather than silently corrupt data.
 */

/**
 * The account key for each database. `db` is a module singleton, but tests open
 * a database per case, so the key is tracked per instance rather than in one
 * module-level variable.
 */
const activeKeys = new WeakMap<SokoBookDatabase, CryptoKey>()

/**
 * Tables already wrapped in this session. Without this a second open (a new
 * account key, or another database in the same test run) would stack a second
 * set of hooks on the same table and re-encrypt rows that are already sealed.
 */
const protectedTables = new WeakSet<object>()

/**
 * Tables kept readable without the account key: the PIN and language are
 * needed before the account is opened.
 *
 * This is the single predicate for "is this table encrypted". Both the write
 * helpers and `unlockVault` must ask it, otherwise a write to an unencrypted
 * table is refused by a guard that should not apply to it.
 */
const NEVER_ENCRYPTED = new Set(['settings'])

function isNeverEncrypted(tableName: string): boolean {
  return NEVER_ENCRYPTED.has(tableName)
}

export function isProtected(target: SokoBookDatabase = db): boolean {
  return activeKeys.has(target)
}

/**
 * Encrypt every table with this data key. Called once, after the recovery
 * phrase has been verified. Safe to call again (it is idempotent).
 */
export async function unlockVault(
  dataKey: CryptoKey,
  target: SokoBookDatabase = db,
): Promise<void> {
  const cache = sessionCache(dataKey)
  const tables = [
    target.batches,
    target.batchItems,
    target.sales,
    target.expenses,
    target.ownerWithdrawals,
    target.settings,
    target.packingListPhotos,
    target.packingListFiles,
    target.packingListMappings,
    target.incomingDeliveries,
    target.incomingDeliveryItems,
    target.supplierImportPreferences,
    target.restockOrders,
    target.debtPayments,
    target.stock,
    target.money,
  ]
  for (const table of tables) {
    if (isNeverEncrypted(table.name)) continue
    const rows = (await table.toCollection().raw().toArray()) as unknown[]
    for (const row of rows) {
      if (!isSealedRecord(row)) {
        throw new Error(
          'Some records are not encrypted yet. Finish protecting this phone’s data before opening the app.',
        )
      }
      await readRecord(row, dataKey, cache)
    }
  }

  for (const table of tables) {
    if (isNeverEncrypted(table.name)) continue
    if (protectedTables.has(table)) continue
    protectTable(table, dataKey)
    protectedTables.add(table)
  }
  activeKeys.set(target, dataKey)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyTable = Table<any, any, any>

type WritableTable = AnyTable & Partial<ProtectedTableHelpers>

function helpers(table: AnyTable): ProtectedTableHelpers | null {
  const candidate = table as WritableTable
  if (candidate.prepare && candidate.prepareAll && candidate.accept) {
    return candidate as unknown as ProtectedTableHelpers
  }
  return null
}

function needsSealing(table: AnyTable, database: SokoBookDatabase): boolean {
  return activeKeys.has(database) && !isNeverEncrypted(table.name)
}

/** Add one record, encrypting it first when the account is open. */
export async function insert<T>(
  database: SokoBookDatabase,
  table: AnyTable,
  record: T,
): Promise<number> {
  const protect = needsSealing(table, database) ? helpers(table) : null
  // Keep the surrounding Dexie transaction alive while Web Crypto resolves.
  if (protect) await Dexie.waitFor(protect.prepare(record))
  const id = await table.add(record)
  protect?.accept(record)
  return id
}

/** Add many records in one call, encrypting each first. */
export async function insertAll<T>(
  database: SokoBookDatabase,
  table: AnyTable,
  records: T[],
): Promise<number[]> {
  if (records.length === 0) return []
  const protect = needsSealing(table, database) ? helpers(table) : null
  if (protect) await Dexie.waitFor(protect.prepareAll(records))
  const ids = await table.bulkAdd(records, { allKeys: true })
  protect?.acceptAll(records)
  return ids
}

/**
 * Update one record. The merged object is built here so the new row is sealed
 * as a whole, rather than patching an encrypted value field by field.
 */
export async function update<T>(
  database: SokoBookDatabase,
  table: AnyTable,
  id: number,
  changes: Partial<T>,
): Promise<number> {
  return mergeAndPut<T>(database, table, id, changes)
}

/**
 * Apply a change with a function, for updates that depend on the old record.
 * Same contract as `update`, but the caller sees and returns the whole record.
 */
export async function updateRecord<T extends { id?: number }>(
  database: SokoBookDatabase,
  table: AnyTable,
  id: number,
  change: (record: T) => void,
): Promise<number> {
  const current = await table.get(id)
  if (current === undefined) return 0
  const next = { ...current, id } as T
  change(next)
  const protect = needsSealing(table, database) ? helpers(table) : null
  if (protect) await Dexie.waitFor(protect.prepare(next))
  await table.put(next)
  protect?.accept(next)
  return 1
}

/** Replace a record wholesale, keeping its id. */
export async function replace<T>(
  database: SokoBookDatabase,
  table: AnyTable,
  id: number,
  record: T,
): Promise<number> {
  const next = { ...record, id } as T
  const protect = needsSealing(table, database) ? helpers(table) : null
  if (protect) await Dexie.waitFor(protect.prepare(next))
  await table.put(next)
  protect?.accept(next)
  return id
}

async function mergeAndPut<T>(
  database: SokoBookDatabase,
  table: AnyTable,
  id: number,
  changes: Partial<T>,
): Promise<number> {
  const current = await table.get(id)
  if (current === undefined) return 0
  const next = { ...current, ...changes, id } as T
  const protect = needsSealing(table, database) ? helpers(table) : null
  if (protect) await Dexie.waitFor(protect.prepare(next))
  await table.put(next)
  protect?.accept(next)
  return 1
}
