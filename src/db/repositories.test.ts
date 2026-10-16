import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SokoBookDatabase } from './database'
import { createRepositories, type Repositories } from './repositories'

describe('sale stock tracking', () => {
  let database: SokoBookDatabase
  let repo: Repositories
  let batchId: number

  beforeEach(async () => {
    database = new SokoBookDatabase(`soko-book-test-${crypto.randomUUID()}`)
    repo = createRepositories(database)
    await database.open()
    batchId = await repo.createBatch({
      name: 'Jeans bale (men)',
      category: 'Jeans',
      buyDate: new Date('2026-10-01'),
      costTotal: 12000,
      quantity: 10,
      unit: 'piece',
      notes: '',
    })
  })

  afterEach(async () => {
    database.close()
    await database.delete()
  })

  async function sell(quantity: number) {
    return repo.createSale({
      date: new Date('2026-10-16'),
      batchId,
      quantity,
      unitPrice: 1500,
      paymentMethod: 'cash',
      note: '',
    })
  }

  it('rejects a sale larger than remaining stock without changing either record', async () => {
    await expect(sell(11)).rejects.toThrow(
      'Sale quantity exceeds stock remaining.',
    )

    expect((await database.batches.get(batchId))?.quantityRemaining).toBe(10)
    expect(await repo.listSales()).toHaveLength(0)
  })

  it('restores the old quantity and applies the edited sale quantity', async () => {
    const saleId = await sell(4)

    await expect(repo.updateSale(saleId, { quantity: 11 })).rejects.toThrow(
      'Sale quantity exceeds stock remaining.',
    )
    expect((await database.batches.get(batchId))?.quantityRemaining).toBe(6)

    await repo.updateSale(saleId, { quantity: 6, unitPrice: 1600 })

    expect((await database.batches.get(batchId))?.quantityRemaining).toBe(4)
    expect(await database.sales.get(saleId)).toMatchObject({
      quantity: 6,
      unitPrice: 1600,
      total: 9600,
    })
  })

  it('restores stock when a sale is soft-deleted and does not restore it twice', async () => {
    const saleId = await sell(4)

    await repo.softDeleteSale(saleId)
    await repo.softDeleteSale(saleId)

    expect((await database.batches.get(batchId))?.quantityRemaining).toBe(10)
    expect(await repo.listSales()).toHaveLength(0)
    expect(await repo.listSales({ includeDeleted: true })).toHaveLength(1)
  })

  it('allows selling the final stock and rejects another sale from the sold-out batch', async () => {
    await sell(10)

    expect((await database.batches.get(batchId))?.quantityRemaining).toBe(0)
    await expect(sell(1)).rejects.toThrow(
      'Sale quantity exceeds stock remaining.',
    )
    expect((await database.batches.get(batchId))?.quantityRemaining).toBe(0)
    expect(await repo.listSales()).toHaveLength(1)
  })

  it('supports editing a sale to use another batch', async () => {
    const saleId = await sell(3)
    const otherBatchId = await repo.createBatch({
      name: 'Shirts',
      category: 'Shirts',
      buyDate: new Date('2026-10-02'),
      costTotal: 5000,
      quantity: 8,
      unit: 'piece',
      notes: '',
    })

    await repo.updateSale(saleId, { batchId: otherBatchId, quantity: 2 })

    expect((await database.batches.get(batchId))?.quantityRemaining).toBe(10)
    expect((await database.batches.get(otherBatchId))?.quantityRemaining).toBe(
      6,
    )
  })
})
