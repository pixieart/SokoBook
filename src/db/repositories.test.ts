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

  it('normalizes item codes as uppercase text without stripping leading zeros', async () => {
    const codedBatchId = await repo.createBatch({
      name: 'Coded test batch',
      buyDate: new Date(),
      notes: '',
      items: [
        {
          code: ' 03hB ',
          name: 'Test item',
          category: 'Test',
          quantity: 1,
          buyingPrice: 100,
          sellingPrice: 150,
        },
      ],
    })

    await expect(repo.listBatchItems(codedBatchId)).resolves.toMatchObject([
      { code: '03HB' },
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

  it('stores an incoming delivery without changing stock until it is received', async () => {
    const before = await database.batchItems.get(itemId)
    const deliveryId = await repo.createIncomingDelivery({
      supplier: 'Sample supplier',
      supplierKey: 'sample supplier',
      reference: 'LOT-FAKE-01',
      date: new Date('2026-10-17T00:00:00'),
      quantityUnit: 'piece',
      totalCost: 3000,
      extraCosts: 0,
      fileName: 'fake-list.xlsx',
      originalFile: new Blob(['fake workbook bytes']),
      fingerprint: 'synthetic-file-fingerprint-1',
      rows: [
        {
          code: 'FAKE-01',
          section: 'Winter',
          name: 'Fake jacket',
          category: 'Jackets',
          listedQuantity: 2,
          buyingPrice: 1000,
          sellingPrice: 1500,
        },
      ],
    })

    expect(await database.batchItems.get(itemId)).toEqual(before)
    expect(await database.batches.count()).toBe(1)
    expect(await repo.getIncomingDelivery(deliveryId)).toMatchObject({
      status: 'pending',
      supplier: 'Sample supplier',
      reference: 'LOT-FAKE-01',
    })
    expect(await repo.listIncomingDeliveryItems(deliveryId)).toMatchObject([
      { name: 'Fake jacket' },
    ])
  })

  it('requires duplicate confirmation and receives only the counted quantity', async () => {
    await repo.markRestockOrdered({ itemId, suggestedQuantity: 5 })
    const deliveryInput = {
      supplier: 'Sample supplier',
      supplierKey: 'sample supplier',
      reference: 'LOT-FAKE-02',
      date: new Date('2026-10-17T00:00:00'),
      quantityUnit: 'bale' as const,
      totalCost: 12000,
      extraCosts: 0,
      fileName: 'another-fake-list.xlsx',
      originalFile: new Blob(['another fake workbook']),
      fingerprint: 'synthetic-file-fingerprint-2',
      rows: [
        {
          code: 'FAKE-02',
          section: 'Winter',
          name: 'Restocked jeans',
          hasDescription: false,
          category: 'Jeans',
          listedQuantity: 2,
          buyingPrice: 6000,
          sellingPrice: 9000,
          matchedItemId: itemId,
        },
      ],
    }
    const deliveryId = await repo.createIncomingDelivery(deliveryInput)
    await expect(
      repo.createIncomingDelivery({
        ...deliveryInput,
        reference: 'LOT-FAKE-03',
      }),
    ).rejects.toThrow('This file was already imported.')
    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(10)

    const receivedBatchId = await repo.receiveIncomingDelivery(deliveryId, [
      {
        id: (await repo.listIncomingDeliveryItems(deliveryId))[0].id,
        receivedQuantity: 1,
        sellingPrice: 9000,
        piecesPerUnit: 5,
      },
    ])

    expect(await database.batchItems.get(itemId)).toMatchObject({
      name: 'Men jeans',
      quantity: 15,
      quantityRemaining: 15,
      buyingPrice: 1200,
      sellingPrice: 9000,
      code: 'FAKE-02',
      supplierCode: 'FAKE-02',
    })
    expect(await repo.getIncomingDelivery(deliveryId)).toMatchObject({
      status: 'received',
    })
    expect(await database.batches.get(receivedBatchId)).toMatchObject({
      costTotal: 6000,
    })
    expect(await repo.listIncomingDeliveryItems(deliveryId)).toMatchObject([
      { listedQuantity: 2, receivedQuantity: 1, piecesPerUnit: 5 },
    ])
    expect(await repo.listRestockOrders()).toMatchObject([
      { itemId, status: 'received', suggestedQuantity: 5 },
    ])
    await expect(repo.receiveIncomingDelivery(deliveryId, [])).rejects.toThrow(
      'already been received',
    )
  })

  it('does not mark a restock as received when the incoming row is unmatched', async () => {
    await repo.markRestockOrdered({ itemId, suggestedQuantity: 4 })
    const deliveryId = await repo.createIncomingDelivery({
      supplier: 'Sample supplier',
      supplierKey: 'sample supplier',
      reference: 'LOT-UNMATCHED-01',
      date: new Date('2026-10-17T00:00:00'),
      quantityUnit: 'piece',
      extraCosts: 0,
      fileName: 'unmatched.csv',
      originalFile: new Blob(['unmatched row']),
      fingerprint: 'synthetic-unmatched-fingerprint',
      rows: [
        {
          section: 'Accessories',
          name: 'New item',
          hasDescription: true,
          category: 'Accessories',
          listedQuantity: 2,
          buyingPrice: 100,
          sellingPrice: 200,
        },
      ],
    })
    const [row] = await repo.listIncomingDeliveryItems(deliveryId)

    await repo.receiveIncomingDelivery(deliveryId, [
      { id: row.id, receivedQuantity: 2, sellingPrice: 200 },
    ])

    expect(await repo.listRestockOrders()).toMatchObject([
      { itemId, status: 'ordered' },
    ])
  })

  it('closes a matched restock order when the confirmed delivery arrives short', async () => {
    await repo.markRestockOrdered({ itemId, suggestedQuantity: 4 })
    const deliveryId = await repo.createIncomingDelivery({
      supplier: 'Sample supplier',
      supplierKey: 'sample supplier',
      reference: 'LOT-SHORT-01',
      date: new Date('2026-10-17T00:00:00'),
      quantityUnit: 'piece',
      extraCosts: 0,
      fileName: 'short-delivery.csv',
      originalFile: new Blob(['short delivery']),
      fingerprint: 'synthetic-short-delivery-fingerprint',
      rows: [
        {
          section: 'Jeans',
          name: 'Men jeans',
          hasDescription: true,
          category: 'Jeans',
          listedQuantity: 4,
          buyingPrice: 1200,
          sellingPrice: 1800,
          matchedItemId: itemId,
        },
      ],
    })
    const [row] = await repo.listIncomingDeliveryItems(deliveryId)

    await repo.receiveIncomingDelivery(deliveryId, [
      { id: row.id, receivedQuantity: 0, sellingPrice: 1800 },
    ])

    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(10)
    expect(await repo.listRestockOrders()).toMatchObject([
      { itemId, status: 'received' },
    ])
  })

  it('blocks receiving a bale without pieces per bale without partially updating stock', async () => {
    const deliveryId = await repo.createIncomingDelivery({
      supplier: 'Sample supplier',
      supplierKey: 'sample supplier',
      reference: 'LOT-FAKE-04',
      date: new Date(),
      quantityUnit: 'bale',
      extraCosts: 0,
      fileName: 'fake-bales.csv',
      originalFile: new Blob(['synthetic rows']),
      fingerprint: 'synthetic-file-fingerprint-4',
      rows: [
        {
          section: 'Winter',
          name: 'Fake coat',
          category: 'Coats',
          listedQuantity: 1,
          buyingPrice: 5000,
          sellingPrice: 8000,
        },
      ],
    })
    const [row] = await repo.listIncomingDeliveryItems(deliveryId)

    await expect(
      repo.receiveIncomingDelivery(deliveryId, [
        {
          id: row.id,
          receivedQuantity: 1,
          sellingPrice: 8000,
        },
      ]),
    ).rejects.toThrow('pieces per bale')
    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(10)
    expect(await repo.getIncomingDelivery(deliveryId)).toMatchObject({
      status: 'pending',
    })
  })

  it('checks bale selling price against buying price per piece', async () => {
    const deliveryId = await repo.createIncomingDelivery({
      supplier: 'Sample supplier',
      supplierKey: 'sample supplier',
      reference: 'LOT-FAKE-05',
      date: new Date(),
      quantityUnit: 'bale',
      extraCosts: 0,
      fileName: 'fake-bale-price.csv',
      originalFile: new Blob(['synthetic rows']),
      fingerprint: 'synthetic-file-fingerprint-5',
      rows: [
        {
          section: 'Winter',
          name: 'Fake coat',
          category: 'Coats',
          listedQuantity: 1,
          buyingPrice: 5000,
          sellingPrice: 900,
        },
      ],
    })
    const [row] = await repo.listIncomingDeliveryItems(deliveryId)

    await expect(
      repo.receiveIncomingDelivery(deliveryId, [
        {
          id: row.id,
          receivedQuantity: 1,
          sellingPrice: 900,
          piecesPerUnit: 5,
        },
      ]),
    ).rejects.toThrow('at least BP per piece')
    expect((await database.batchItems.get(itemId))?.quantityRemaining).toBe(10)
    expect(await repo.getIncomingDelivery(deliveryId)).toMatchObject({
      status: 'pending',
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
      listPrice: 1800,
      buyingPriceAtSale: 1200,
      categoryAtSale: 'Jeans',
      total: 9600,
    })
  })

  it('keeps the original buying price on a sale when the item price later changes', async () => {
    const saleId = await sell(2)
    await database.batchItems.update(itemId, { buyingPrice: 1600 })

    await repo.updateSale(saleId, { quantity: 3 })

    expect(await database.sales.get(saleId)).toMatchObject({
      buyingPriceAtSale: 1200,
      categoryAtSale: 'Jeans',
      quantity: 3,
      total: 4500,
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
