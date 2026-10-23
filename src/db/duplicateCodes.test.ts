import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SokoBookDatabase } from './database'
import {
  createRepositories,
  DUPLICATE_CODE_ERROR,
  type Repositories,
} from './repositories'

function item(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Mens trouser',
    category: 'Trousers',
    quantity: 10,
    buyingPrice: 1500,
    sellingPrice: 2400,
    ...overrides,
  }
}

describe('duplicate item codes are refused', () => {
  let database: SokoBookDatabase
  let repo: Repositories
  let batchId: number

  beforeEach(async () => {
    database = new SokoBookDatabase(`soko-book-dup-${crypto.randomUUID()}`)
    repo = createRepositories(database)
    await database.open()
    batchId = await repo.createBatch({
      name: 'Bale A',
      buyDate: new Date('2026-10-01'),
      costTotal: 0,
      notes: '',
      items: [],
    })
  })

  afterEach(async () => {
    await database.delete()
  })

  it('refuses a code already in stock', async () => {
    await repo.createBatchItems(batchId, [item({ code: '03H' })])

    await expect(
      repo.createBatchItems(batchId, [item({ code: '03h' })]),
    ).rejects.toThrow(DUPLICATE_CODE_ERROR)
  })

  it('refuses two rows with the same code in one import', async () => {
    await expect(
      repo.createBatchItems(batchId, [
        item({ code: '03H' }),
        item({ code: ' 03h ' }),
      ]),
    ).rejects.toThrow(DUPLICATE_CODE_ERROR)
    // The refused import must not have written either row.
    const items = await repo.listBatchItems(batchId)
    expect(items.some((entry) => entry.code === '03H')).toBe(false)
  })

  it('allows the same code for a different supplier', async () => {
    await repo.createBatchItems(batchId, [
      item({ code: '03H', supplierKey: 'supplier-a' }),
    ])
    await expect(
      repo.createBatchItems(batchId, [
        item({ code: '03H', supplierKey: 'supplier-b' }),
      ]),
    ).resolves.toBeDefined()
  })

  it('allows the same code in a different section of one supplier', async () => {
    await repo.createBatchItems(batchId, [
      item({ code: '03H', supplierKey: 'a', supplierSection: 'men' }),
    ])
    await expect(
      repo.createBatchItems(batchId, [
        item({ code: '03H', supplierKey: 'a', supplierSection: 'women' }),
      ]),
    ).resolves.toBeDefined()
  })

  it('allows items without codes to repeat', async () => {
    await expect(
      repo.createBatchItems(batchId, [item(), item()]),
    ).resolves.toBeDefined()
  })

  it('ignores a deleted item with the same code', async () => {
    const [existingId] = await repo.createBatchItems(batchId, [
      item({ code: '03H' }),
    ])
    await repo.softDeleteBatchItem(existingId)

    await expect(
      repo.createBatchItems(batchId, [item({ code: '03H' })]),
    ).resolves.toBeDefined()
  })

  it('refuses an edit that moves a code onto another item', async () => {
    const [firstId] = await repo.createBatchItems(batchId, [
      item({ code: '03H' }),
    ])
    const [secondId] = await repo.createBatchItems(batchId, [
      item({ code: '07B' }),
    ])

    await expect(
      repo.updateBatchItem(secondId, { code: '03H' }),
    ).rejects.toThrow(DUPLICATE_CODE_ERROR)
    expect(firstId).not.toBe(secondId)
  })

  it('allows saving an item without changing its code', async () => {
    const [id] = await repo.createBatchItems(batchId, [item({ code: '03H' })])
    await expect(
      repo.updateBatchItem(id, { sellingPrice: 2500 }),
    ).resolves.toBeUndefined()
  })
})
