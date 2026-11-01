import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import {
  createWrappedDataKey,
  decryptValue,
  ENCRYPTED_PREFIX,
  encryptValue,
  isEncryptedValue,
  protectTable,
  unwrapDataKey,
  type ProtectedTableHelpers,
} from './dataVault'
import { createRecoveryWords, recoveryPhrase } from './recoveryKey'

interface Row {
  id?: number
  name: string
  amount: number
}

function phrase() {
  return recoveryPhrase(createRecoveryWords())
}

async function openProtected(name: string, dataKey: CryptoKey) {
  const database = new Dexie(name)
  database.version(1).stores({ rows: '++id' })
  const table = database.table<Row, number>('rows')
  protectTable(table, dataKey)
  return { database, table, helpers: table as unknown as ProtectedTableHelpers }
}

describe('encrypting values', () => {
  it('round-trips objects through AES-GCM', async () => {
    const { dataKey } = await createWrappedDataKey(phrase())
    const value = { name: 'Jeans', amount: 1200 }
    const cipher = await encryptValue(value, dataKey)

    expect(isEncryptedValue(cipher)).toBe(true)
    expect(cipher.startsWith(ENCRYPTED_PREFIX)).toBe(true)
    expect(cipher).not.toContain('Jeans')
    // A fresh IV per write means the same value never produces the same bytes.
    expect(await encryptValue(value, dataKey)).not.toBe(cipher)
    await expect(decryptValue(cipher, dataKey)).resolves.toEqual(value)
  })

  it('refuses to decrypt with a different account key', async () => {
    const first = await createWrappedDataKey(phrase())
    const second = await createWrappedDataKey(phrase())
    const cipher = await encryptValue({ secret: 'sales' }, first.dataKey)
    await expect(decryptValue(cipher, second.dataKey)).rejects.toThrow()
  })
})

describe('wrapping the data key with the recovery phrase', () => {
  it('unwraps with the same phrase and not with another', async () => {
    const words = phrase()
    const { wrapped, dataKey } = await createWrappedDataKey(words)

    const reopened = await unwrapDataKey(words, wrapped)
    expect(reopened).not.toBeNull()

    const cipher = await encryptValue({ total: 500 }, dataKey)
    await expect(decryptValue(cipher, reopened!)).resolves.toEqual({
      total: 500,
    })
    await expect(unwrapDataKey(phrase(), wrapped)).resolves.toBeNull()
  })

  it('rejects a tampered wrapped key', async () => {
    const words = phrase()
    const { wrapped } = await createWrappedDataKey(words)
    const tampered = { ...wrapped, wrapped: btoa('not-the-real-key') }
    await expect(unwrapDataKey(words, tampered)).resolves.toBeNull()
  })
})

describe('a protected Dexie table', () => {
  it('stores ciphertext and reads the record back', async () => {
    const { dataKey } = await createWrappedDataKey(phrase())
    const { database, table, helpers } = await openProtected(
      `vault-${crypto.randomUUID()}`,
      dataKey,
    )

    // No id here: Dexie does not store an `id` field on an auto-incremented
    // table, it puts the key in the row's key path. Including one made the
    // stored row keep the plaintext `id` beside `cipher`.
    const draft: Row = { name: 'Red dress', amount: 900 }
    await helpers.prepare!(draft)
    const id = await table.add(draft)

    // What is physically on disk, bypassing the reading hook.
    const raw = (await database
      .table('rows')
      .toCollection()
      .raw()
      .toArray()) as unknown as Record<string, unknown>[]
    expect(raw).toHaveLength(1)
    expect(raw[0].id).toBe(id)
    expect(typeof raw[0].cipher).toBe('string')
    expect(JSON.stringify(raw)).not.toContain('Red dress')

    // What the app sees.
    await expect(table.get(id)).resolves.toEqual({
      id,
      name: 'Red dress',
      amount: 900,
    })

    await database.delete()
  })

  it('preserves dates and attached files inside encrypted records', async () => {
    const { dataKey } = await createWrappedDataKey(phrase())
    const recordedAt = new Date('2026-10-18T12:30:00.000Z')
    const originalFile = new Blob(['packing list'], {
      type: 'text/plain',
    })
    const cipher = await encryptValue({ recordedAt, originalFile }, dataKey)

    const opened = await decryptValue<{
      recordedAt: Date
      originalFile: Blob
    }>(cipher, dataKey)

    expect(opened.recordedAt).toEqual(recordedAt)
    expect(opened.originalFile).toBeInstanceOf(Blob)
    expect(opened.originalFile.type).toBe('text/plain')
    await expect(opened.originalFile.text()).resolves.toBe('packing list')
  })
})
