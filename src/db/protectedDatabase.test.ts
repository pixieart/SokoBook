import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { SokoBookDatabase } from './database'
import { isProtected, unlockVault } from './protectedDatabase'
import { createRepositories, type Repositories } from './repositories'
import { createWrappedDataKey } from './dataVault'
import { createRecoveryWords, recoveryPhrase } from './recoveryKey'
import { sealExistingRows } from './backupSealing'

/*
 * The whole app, driven through the repositories, with the vault open.
 *
 * These are the same journeys the unencrypted suite covers; here every record
 * passes through AES-GCM and every query is answered from decrypted rows. If
 * one of these breaks, the login would hand a trader a broken shop.
 */

async function shop() {
  const database = new SokoBookDatabase(`vault-shop-${crypto.randomUUID()}`)
  await database.open()
  const { dataKey } = await createWrappedDataKey(
    recoveryPhrase(createRecoveryWords()),
  )
  // unlockVault protects every table of this instance and attaches the write
  // helpers to them, so repositories built over it behave exactly as in the
  // app -- including refusing a write that was never sealed.
  await unlockVault(dataKey, database)
  const repo = createRepositories(database)
  return { database, repo }
}

describe('the repositories with encryption on', () => {
  let repo: Repositories
  let database: SokoBookDatabase

  beforeEach(async () => {
    ;({ repo, database } = await shop())
  })

  it('attaches repository encryption helpers before use', () => {
    expect(isProtected(database)).toBe(true)
    expect(
      (database.batches as unknown as { prepare?: unknown }).prepare,
    ).toBeTypeOf('function')
  })

  it('seals records already on the phone before opening the vault', async () => {
    const database = new SokoBookDatabase(
      `vault-migration-${crypto.randomUUID()}`,
    )
    await database.open()
    const plainRepositories = createRepositories(database)
    await plainRepositories.createBatch({
      name: 'Existing stock',
      buyDate: new Date('2026-10-01'),
      notes: 'Keep this',
    })
    await database.stock.add({ name: 'Legacy stock record' })
    await database.money.add({ note: 'Legacy money record' })
    const { dataKey } = await createWrappedDataKey(
      recoveryPhrase(createRecoveryWords()),
    )

    await sealExistingRows(database, dataKey)
    await unlockVault(dataKey, database)

    const [existing] = await createRepositories(database).listBatches()
    expect(existing.name).toBe('Existing stock')
    const raw = await database.table('batches').toCollection().raw().toArray()
    expect(JSON.stringify(raw)).not.toContain('Existing stock')
    const rawLegacy = await database.stock.toCollection().raw().toArray()
    expect(JSON.stringify(rawLegacy)).not.toContain('Legacy stock record')
    expect(JSON.stringify(rawLegacy)).toContain('sbenc1:')
    await expect(database.stock.toArray()).resolves.toMatchObject([
      { name: 'Legacy stock record' },
    ])
    database.close()
    await database.delete()
  })

  it('records a batch, an item and a sale across the encrypted tables', async () => {
    const batchId = await repo.createBatch({
      name: 'Jeans bale',
      buyDate: new Date('2026-10-01'),
      costTotal: 12000,
      notes: 'Gikomba',
      items: [
        {
          name: 'Men jeans',
          category: 'jeans',
          quantity: 10,
          buyingPrice: 1200,
          sellingPrice: 1800,
        },
      ],
    })

    const [item] = await repo.listBatchItems(batchId)
    expect(item.name).toBe('Men jeans')

    const saleId = await repo.createSale({
      date: new Date('2026-10-02'),
      batchId,
      itemId: item.id,
      quantity: 2,
      unitPrice: 1700,
      paymentMethod: 'cash',
      note: '',
    })

    const [sale] = await repo.listSales()
    expect(sale.id).toBe(saleId)
    expect(sale.total).toBe(3400)
    expect(sale.buyingPriceAtSale).toBe(1200)

    // Stock drops through the encrypted row.
    const after = await repo.listBatchItems(batchId)
    expect(after[0].quantityRemaining).toBe(8)
  })

  it('updates and soft-deletes through the merge path', async () => {
    const batchId = await repo.createBatch({
      name: 'Dresses',
      buyDate: new Date('2026-10-01'),
      notes: '',
      items: [
        {
          name: 'Red dress',
          category: 'dress',
          quantity: 5,
          buyingPrice: 500,
          sellingPrice: 900,
        },
      ],
    })
    const [item] = await repo.listBatchItems(batchId)

    await repo.updateBatchItem(item.id, { sellingPrice: 950, name: 'Red' })
    const [updated] = await repo.listBatchItems(batchId)
    expect(updated.sellingPrice).toBe(950)
    expect(updated.name).toBe('Red')
    expect(updated.quantity).toBe(5)

    await repo.softDeleteBatch(batchId)
    expect(await repo.listBatches()).toHaveLength(0)
    expect(await repo.listBatches({ includeDeleted: true })).toHaveLength(1)
  })

  it('keeps the credit-sale payment rules working', async () => {
    const batchId = await repo.createBatch({
      name: 'Shoes',
      buyDate: new Date('2026-10-01'),
      notes: '',
      items: [
        {
          name: 'Sneakers',
          category: 'shoes',
          quantity: 4,
          buyingPrice: 400,
          sellingPrice: 1000,
        },
      ],
    })
    const [item] = await repo.listBatchItems(batchId)
    const saleId = await repo.createSale({
      date: new Date('2026-10-02'),
      batchId,
      itemId: item.id,
      quantity: 1,
      unitPrice: 1000,
      paymentMethod: 'credit',
      customerName: 'Asha',
      note: '',
    })

    await repo.createDebtPayment({
      saleId,
      date: new Date('2026-10-03'),
      amount: 400,
      note: 'part',
    })
    await expect(
      repo.createDebtPayment({
        saleId,
        date: new Date('2026-10-04'),
        amount: 700,
        note: 'too much',
      }),
    ).rejects.toThrow('more than the amount still owed')

    const payments = await repo.listDebtPayments()
    expect(payments).toHaveLength(1)

    // A sale with payments cannot be deleted.
    await expect(repo.softDeleteSale(saleId)).rejects.toThrow('debt payments')
  })

  it('finds delivery items without querying an encrypted index', async () => {
    const deliveryId = await repo.createIncomingDelivery({
      supplier: 'Mombasa Textiles',
      supplierKey: 'mombasa textiles',
      reference: 'INV-1',
      date: new Date('2026-10-01'),
      quantityUnit: 'piece',
      extraCosts: 0,
      fileName: 'packing.xlsx',
      originalFile: new Blob(['x']),
      fingerprint: 'abc123',
      rows: [
        {
          section: 'A',
          name: 'Kikoi',
          category: 'fabric',
          listedQuantity: 10,
          buyingPrice: 300,
        },
      ],
    })

    const rows = await repo.listIncomingDeliveryItems(deliveryId)
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('Kikoi')

    // Saving the same file again is caught by the duplicate check.
    await expect(
      repo.createIncomingDelivery({
        supplier: 'Mombasa Textiles',
        supplierKey: 'mombasa textiles',
        reference: 'INV-1',
        date: new Date('2026-10-01'),
        quantityUnit: 'piece',
        extraCosts: 0,
        fileName: 'packing.xlsx',
        originalFile: new Blob(['x']),
        fingerprint: 'abc123',
        rows: [
          {
            section: 'A',
            name: 'Kikoi',
            category: 'fabric',
            listedQuantity: 10,
            buyingPrice: 300,
          },
        ],
      }),
    ).rejects.toThrow('already imported')
  })

  it('leaves nothing readable in the raw tables', async () => {
    await repo.createBatch({
      name: 'Secret bale',
      buyDate: new Date('2026-10-01'),
      costTotal: 5000,
      notes: '',
      items: [
        {
          name: 'Hidden jeans',
          category: 'jeans',
          quantity: 3,
          buyingPrice: 50,
          sellingPrice: 90,
        },
      ],
    })

    for (const table of ['batches', 'batchItems'] as const) {
      const raw = (await database
        .table(table)
        .toCollection()
        .raw()
        .toArray()) as unknown[]
      const text = JSON.stringify(raw)
      expect(text).not.toContain('Secret bale')
      expect(text).not.toContain('Hidden jeans')
      expect(text).toContain('sbenc1:')
    }
  })

  it('keeps suppliers and packing photos readable to the app', async () => {
    const batchId = await repo.createBatch({
      name: 'Kids',
      buyDate: new Date('2026-10-01'),
      notes: '',
      items: [],
    })
    await repo.attachPackingListPhoto(batchId, 'list.png', new Blob(['img']))
    const photos = await repo.listPackingListPhotos(batchId)
    expect(photos).toHaveLength(1)
    expect(photos[0].filename).toBe('list.png')
    expect(photos[0].image).toBeInstanceOf(Blob)

    await repo.saveSupplierImportPreferences({
      supplierKey: 'ABC',
      supplier: 'ABC Ltd',
      mapping: { name: 'Item' },
      itemNames: {},
    })
    const prefs = await repo.getSupplierImportPreferences('ABC')
    expect(prefs?.supplier).toBe('ABC Ltd')
  })
})
