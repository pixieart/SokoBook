import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { SokoBookDatabase } from './database'

describe('item-level and incoming-delivery database migrations', () => {
  let legacyDatabase: Dexie | undefined
  let upgradedDatabase: SokoBookDatabase | undefined
  let databaseName = ''

  afterEach(async () => {
    legacyDatabase?.close()
    upgradedDatabase?.close()
    await Dexie.delete(databaseName)
  })

  it('keeps existing records and links old sales to a default item', async () => {
    databaseName = `soko-book-migration-${crypto.randomUUID()}`
    legacyDatabase = new Dexie(databaseName)
    legacyDatabase.version(1).stores({
      stock: '++id',
      sales: '++id',
      money: '++id',
    })
    legacyDatabase.version(2).stores({
      batches: '++id, isDeleted, buyDate',
      sales: '++id, date, batchId, isDeleted',
      expenses: '++id, date, category, isDeleted',
      ownerWithdrawals: '++id, date, isDeleted',
      settings: 'id, isDeleted',
      stock: '++id',
      money: '++id',
    })
    await legacyDatabase.open()

    const batchId = 1
    await legacyDatabase.table('batches').put({
      id: batchId,
      name: 'Jeans bale (men)',
      category: 'Jeans',
      buyDate: new Date('2026-10-01'),
      costTotal: 12000,
      quantity: 10,
      unit: 'piece',
      quantityRemaining: 7,
      sellingPricePerUnit: 1800,
      notes: 'Legacy batch note',
      isDeleted: false,
    })
    const saleId = 1
    await legacyDatabase.table('sales').put({
      id: saleId,
      date: new Date('2026-10-16'),
      batchId,
      quantity: 3,
      unitPrice: 1800,
      total: 5400,
      paymentMethod: 'cash',
      note: '',
      isDeleted: false,
    })
    await legacyDatabase.table('expenses').add({
      date: new Date('2026-10-16'),
      category: 'transport',
      amount: 300,
      note: '',
      isDeleted: false,
    })
    await legacyDatabase.table('ownerWithdrawals').put({
      id: 1,
      date: new Date('2026-10-16'),
      amount: 500,
      note: 'Legacy withdrawal',
      isDeleted: false,
    })
    await legacyDatabase.table('settings').put({
      id: 1,
      language: 'sw',
      weeklyPayYourself: 2000,
      isDeleted: false,
    })
    legacyDatabase.close()

    upgradedDatabase = new SokoBookDatabase(databaseName)
    await upgradedDatabase.open()

    const batch = await upgradedDatabase.batches.get(batchId)
    const [item] = await upgradedDatabase.batchItems
      .where('batchId')
      .equals(batchId)
      .toArray()
    const sale = await upgradedDatabase.sales.get(saleId)

    expect(batch).toMatchObject({
      name: 'Jeans bale (men)',
      unit: 'piece',
      costTotal: 12000,
      notes: 'Legacy batch note',
      isDeleted: false,
    })
    expect(batch).not.toHaveProperty('quantity')
    expect(item).toMatchObject({
      batchId,
      name: 'Whole bale',
      category: 'Jeans',
      quantity: 10,
      quantityRemaining: 7,
      buyingPrice: 1200,
      sellingPrice: 1800,
      isDeleted: false,
    })
    expect(sale).toMatchObject({
      batchId,
      itemId: item.id,
      quantity: 3,
      listPrice: 1800,
      buyingPriceAtSale: 1200,
      categoryAtSale: 'Jeans',
      total: 5400,
    })
    expect(await upgradedDatabase.incomingDeliveries.count()).toBe(0)
    expect(await upgradedDatabase.incomingDeliveryItems.count()).toBe(0)
    expect(upgradedDatabase.tables.map((table) => table.name)).toContain(
      'debtPayments',
    )
    expect(await upgradedDatabase.debtPayments.count()).toBe(0)
    expect(await upgradedDatabase.expenses.count()).toBe(1)
    expect(await upgradedDatabase.ownerWithdrawals.get(1)).toMatchObject({
      amount: 500,
      note: 'Legacy withdrawal',
    })
    expect(await upgradedDatabase.settings.get(1)).toMatchObject({
      language: 'sw',
      weeklyPayYourself: 2000,
    })
  })
})
