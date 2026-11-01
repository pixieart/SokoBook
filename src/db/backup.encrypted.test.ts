import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createBackup,
  createCsvExport,
  parseBackup,
  restoreBackup,
} from './backup'
import { SokoBookDatabase } from './database'
import { createRepositories } from './repositories'
import { createWrappedDataKey, ENCRYPTED_PREFIX } from './dataVault'
import { createRecoveryWords, recoveryPhrase } from './recoveryKey'
import { readTable } from './backupSealing'
import { unlockVault } from './protectedDatabase'

/*
 * Backup and restore over an encrypted database.
 *
 * The contract these pin down:
 *   - A backup of a sealed shop contains the trader's data in readable form,
 *     because a backup is the file a trader keeps for a phone that is lost or
 *     wiped. It is protected by the recovery key, held outside the file.
 *   - Restoring into a sealed shop re-seals every row, so what lands on disk
 *     is ciphertext again -- never a plaintext row in an encrypted database.
 *   - Restoring a plaintext backup into a sealed shop seals it on the way in.
 *   - The whole file carries a checksum, so a backup damaged in transit is
 *     refused instead of silently restoring broken rows.
 */

interface Shop {
  database: SokoBookDatabase
  name: string
  dataKey: CryptoKey
}

let shops: Shop[] = []

async function openShop(sealed: boolean): Promise<Shop> {
  const name = `backup-encrypted-${crypto.randomUUID()}`
  const database = new SokoBookDatabase(name)
  await database.open()
  const { dataKey } = await createWrappedDataKey(
    recoveryPhrase(createRecoveryWords()),
  )
  if (sealed) {
    const { sealExistingRows } = await import('./backupSealing')
    await sealExistingRows(database, dataKey)
    await unlockVault(dataKey, database)
  }
  const shop = { database, name, dataKey }
  shops.push(shop)
  return shop
}

async function seed(shop: Shop) {
  const repositories = createRepositories(shop.database)
  const batchId = await repositories.createBatch({
    name: 'Jeans bale',
    buyDate: new Date('2026-10-01T08:00:00'),
    costTotal: 1000,
    notes: 'Local note',
    items: [
      {
        name: 'Blue jeans',
        category: 'Jeans',
        quantity: 2,
        buyingPrice: 500,
        sellingPrice: 900,
      },
    ],
  })
  const item = (await repositories.listBatchItems(batchId))[0]
  const saleId = await repositories.createSale({
    date: new Date('2026-10-18T10:00:00'),
    batchId,
    itemId: item.id,
    quantity: 1,
    unitPrice: 900,
    paymentMethod: 'credit',
    customerName: 'Amina',
    note: '',
  })
  await repositories.createDebtPayment({
    saleId,
    date: new Date('2026-10-18T12:00:00'),
    amount: 200,
    note: 'Part paid',
  })
  await repositories.attachPackingListPhoto(
    batchId,
    'paper-list.png',
    new Blob(['packing-photo'], { type: 'image/png' }),
  )
  await repositories.attachPackingListFile(
    batchId,
    new File(['packing-file'], 'packing-list.csv', { type: 'text/csv' }),
    1,
  )
  await repositories.createSettings({ language: 'sw', largerText: true })
  return { batchId, saleId }
}

async function rawRows(database: SokoBookDatabase, table: string) {
  return (await database.table(table).toCollection().raw().toArray()) as Record<
    string,
    unknown
  >[]
}

beforeEach(() => {
  shops = []
})

afterEach(async () => {
  for (const shop of shops) {
    shop.database.close()
    await shop.database.delete()
  }
})

describe('backup of an encrypted shop', () => {
  it('requires the open recovery key to export encrypted records', async () => {
    const shop = await openShop(true)

    await expect(createBackup(shop.database)).rejects.toThrow(
      'Open the recovery key',
    )
    await expect(createCsvExport(shop.database)).rejects.toThrow(
      'Open the recovery key',
    )
  })

  it('exports readable records, not ciphertext', async () => {
    const shop = await openShop(true)
    await seed(shop)

    const text = JSON.stringify(await createBackup(shop.database, shop.dataKey))

    expect(text).toContain('Jeans bale')
    expect(text).toContain('Amina')
    expect(text).not.toContain(ENCRYPTED_PREFIX)
  })

  it('restores into another encrypted shop as sealed rows', async () => {
    const source = await openShop(true)
    const { batchId, saleId } = await seed(source)
    const parsed = await parseBackup(
      JSON.stringify(await createBackup(source.database, source.dataKey)),
    )

    const destination = await openShop(true)
    await restoreBackup(destination.database, parsed, destination.dataKey)

    // The app can read it back. (Restored rows are not in the hook layer's
    // per-session cache, which is exactly what `readTable` is for.)
    const batches = await readTable(
      destination.database,
      'batches',
      destination.dataKey,
    )
    // `toMatchObject` compares id by value, not identity; the explicit check
    // below is what proves the restored row kept its key.
    expect(batches).toMatchObject([{ name: 'Jeans bale' }])
    expect(batches[0].id).toBe(batchId)
    const sales = await readTable(
      destination.database,
      'sales',
      destination.dataKey,
    )
    expect(sales).toMatchObject([{ customerName: 'Amina' }])
    expect(sales[0].id).toBe(saleId)
    const photos = await readTable(
      destination.database,
      'packingListPhotos',
      destination.dataKey,
    )
    expect(photos[0].image).toBeInstanceOf(Blob)
    await expect((photos[0].image as Blob).text()).resolves.toBe(
      'packing-photo',
    )
    const files = await readTable(
      destination.database,
      'packingListFiles',
      destination.dataKey,
    )
    expect(files[0].data).toBeInstanceOf(File)
    await expect((files[0].data as File).text()).resolves.toBe('packing-file')

    // ...and at rest it is ciphertext, not what parseBackup accepted.
    const raw = await rawRows(destination.database, 'batches')
    expect(JSON.stringify(raw)).not.toContain('Jeans bale')
    expect(typeof raw[0].cipher).toBe('string')
  })

  it('seals a plaintext backup restored into an encrypted shop', async () => {
    const plain = await openShop(false)
    const { batchId } = await seed(plain)
    const parsed = await parseBackup(
      JSON.stringify(await createBackup(plain.database)),
    )

    const destination = await openShop(true)
    await restoreBackup(destination.database, parsed, destination.dataKey)

    const restored = await readTable(
      destination.database,
      'batches',
      destination.dataKey,
    )
    expect(restored).toMatchObject([{ name: 'Jeans bale' }])
    expect(restored[0].id).toBe(batchId)
    const raw = await rawRows(destination.database, 'batches')
    expect(JSON.stringify(raw)).not.toContain('Jeans bale')
    expect(raw[0].id).toBe(batchId)
  })

  it('rejects a backup edited after it was made', async () => {
    const shop = await openShop(true)
    await seed(shop)
    const backup = await createBackup(shop.database, shop.dataKey)
    const tampered = {
      ...backup,
      tables: {
        ...backup.tables,
        batches: backup.tables.batches.map((row) => ({
          ...(row as Record<string, unknown>),
          name: 'Tampered bale',
        })),
      },
    }

    await expect(parseBackup(JSON.stringify(tampered))).rejects.toThrow(
      /changed|damaged/i,
    )
  })

  it('refuses a restore that would leave the shop half written', async () => {
    const shop = await openShop(true)
    await seed(shop)
    const parsed = await parseBackup(
      JSON.stringify(await createBackup(shop.database, shop.dataKey)),
    )
    // A row whose id cannot be kept beside the ciphertext. parseBackup would
    // reject this, but a programmatic caller can reach restoreBackup directly,
    // and a sealed row stores its id outside the encrypted payload.
    const broken = {
      ...parsed,
      tables: {
        ...parsed.tables,
        batches: [{ ...parsed.tables.batches[0], id: undefined }],
      },
    } as typeof parsed

    await expect(
      restoreBackup(shop.database, broken, shop.dataKey),
    ).rejects.toThrow(/batches row 1/)
    // The existing shop is untouched.
    expect(
      await readTable(shop.database, 'batches', shop.dataKey),
    ).toMatchObject([{ name: 'Jeans bale' }])
  })

  it('exports CSV with readable record data', async () => {
    const shop = await openShop(true)
    await seed(shop)

    const csv = await createCsvExport(shop.database, shop.dataKey)

    expect(csv).toContain('Jeans bale')
    expect(csv).not.toContain(ENCRYPTED_PREFIX)
  })
})
