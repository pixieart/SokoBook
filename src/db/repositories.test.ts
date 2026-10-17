import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SokoBookDatabase } from './database'
import { createRepositories, type Repositories } from './repositories'

describe('item-level sale stock tracking', () => {
  let database: SokoBookDatabase
  let repo: Repositories
  let batchId: number
  let itemId: number

  beforeEach(async () => {
    database = new SokoBookDatabase(`soko-book-test-${crypto.randomUUID()}`)
    repo = createRepositories(database)
    await database.open()
    batchId = await repo.createBatch({
      name: 'Jeans bale',
      buyDate: new Date('2026-10-01'),
      costTotal: 12000,
      notes: '',
      items: [
        {
          name: 'Men jeans',
          category: 'Jeans',
          quantity: 10,
          buyingPrice: 1200,
          sellingPrice: 1800,
        },
      ],
    })
    itemId = (await repo.listBatchItems(batchId))[0].id
  })

  afterEach(async () => {
    database.close()
    await database.delete()
  })

  async function sell(quantity: number, selectedItemId = itemId) {
    return repo.createSale({
      date: new Date(),
      batchId,
      itemId: selectedItemId,
      quantity,
      unitPrice: 1500,
      paymentMethod: 'cash',
      note: '',
    })
  }

  it('creates a default Whole bale item when no packing list is provided', async () => {
    const defaultBatchId = await repo.createBatch({
      name: 'Unpacked bale',
      buyDate: new Date(),
      notes: '',
    })

    await expect(repo.listBatchItems(defaultBatchId)).resolves.toMatchObject([
      {
        name: 'Whole bale',
        quantity: 1,
        quantityRemaining: 1,
        buyingPrice: 0,
        sellingPrice: 0,
      },
    ])
  })

  it('stores packing-list photos and remembered columns in this database', async () => {
    const image = new Blob(['sample paper list'], { type: 'image/png' })
    await repo.attachPackingListPhoto(batchId, 'paper.png', image)
    await repo.savePackingListMapping({
      name: 'Item Description',
      buyingPrice: 'B.P.',
    })

    const [photo] = await repo.listPackingListPhotos(batchId)
    expect(photo).toMatchObject({ batchId, filename: 'paper.png' })
    expect(await photo.image.text()).toBe('sample paper list')
    await expect(repo.getPackingListMapping()).resolves.toEqual({
      name: 'Item Description',
      buyingPrice: 'B.P.',
    })
  })

  it('rejects a sale larger than remaining stock without changing either record', async () => {
    await expect(sell(11)).rejects.toThrow(
      'Sale quantity exceeds stock remaining.',
    )

    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(10)
    expect(await repo.listSales()).toHaveLength(0)
  })

  it('restores the old quantity and applies the edited sale quantity', async () => {
    const saleId = await sell(4)

    await expect(repo.updateSale(saleId, { quantity: 11 })).rejects.toThrow(
      'Sale quantity exceeds stock remaining.',
    )
    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(6)

    await repo.updateSale(saleId, { quantity: 6, unitPrice: 1600 })

    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(4)
    expect(await database.sales.get(saleId)).toMatchObject({
      itemId,
      quantity: 6,
      unitPrice: 1600,
      total: 9600,
    })
  })

  it('restores item stock when a sale is soft-deleted, without restoring twice', async () => {
    const saleId = await sell(4)

    await repo.softDeleteSale(saleId)
    await repo.softDeleteSale(saleId)

    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(10)
    expect(await repo.listSales()).toHaveLength(0)
    expect(await repo.listSales({ includeDeleted: true })).toHaveLength(1)
  })

  it('allows selling the final items and rejects another sale from sold-out stock', async () => {
    await sell(10)

    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(0)
    await expect(sell(1)).rejects.toThrow(
      'Sale quantity exceeds stock remaining.',
    )
    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(0)
    expect(await repo.listSales()).toHaveLength(1)
  })

  it('restores the original item and deducts from the edited item', async () => {
    const saleId = await sell(3)
    const secondItemId = await repo.createBatchItem(batchId, {
      name: 'Women jeans',
      category: 'Jeans',
      quantity: 8,
      buyingPrice: 1000,
      sellingPrice: 1600,
    })

    await repo.updateSale(saleId, { itemId: secondItemId, quantity: 2 })

    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(10)
    expect(
      (await database.batchItems.get(secondItemId))?.quantityRemaining,
    ).toBe(6)
  })
})
