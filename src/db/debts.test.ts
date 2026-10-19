import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SokoBookDatabase } from './database'
import { createRepositories, type Repositories } from './repositories'

describe('credit debt payment records', () => {
  let database: SokoBookDatabase
  let repositories: Repositories
  let saleId: number

  beforeEach(async () => {
    database = new SokoBookDatabase(`soko-book-debts-${crypto.randomUUID()}`)
    await database.open()
    repositories = createRepositories(database)
    const batchId = await repositories.createBatch({
      name: 'Jeans bale',
      buyDate: new Date('2026-10-01'),
      notes: '',
      items: [
        {
          name: 'Jeans',
          category: 'Jeans',
          quantity: 3,
          buyingPrice: 500,
          sellingPrice: 900,
        },
      ],
    })
    const itemId = (await repositories.listBatchItems(batchId))[0].id
    saleId = await repositories.createSale({
      date: new Date('2026-10-18'),
      batchId,
      itemId,
      quantity: 2,
      unitPrice: 900,
      paymentMethod: 'credit',
      customerName: 'Amina',
      note: '',
    })
  })

  afterEach(async () => {
    database.close()
    await database.delete()
  })

  it('records partial payments until the credit sale is fully paid', async () => {
    await repositories.createDebtPayment({
      saleId,
      date: new Date('2026-10-18T12:00:00'),
      amount: 500,
      note: 'First part',
    })
    await repositories.createDebtPayment({
      saleId,
      date: new Date('2026-10-19T12:00:00'),
      amount: 1300,
      note: 'Final part',
    })

    await expect(repositories.listDebtPayments()).resolves.toMatchObject([
      { saleId, amount: 1300, isDeleted: false },
      { saleId, amount: 500, isDeleted: false },
    ])
    await expect(
      repositories.createDebtPayment({
        saleId,
        date: new Date(),
        amount: 1,
        note: '',
      }),
    ).rejects.toThrow('more than the amount still owed')
  })

  it('does not permit debt payments for non-credit sales', async () => {
    await repositories.updateSale(saleId, { paymentMethod: 'cash' })
    await expect(
      repositories.createDebtPayment({
        saleId,
        date: new Date(),
        amount: 1,
        note: '',
      }),
    ).rejects.toThrow('only be recorded for active credit sales')
  })

  it('updates and soft-deletes payments without losing the audit trail', async () => {
    const paymentId = await repositories.createDebtPayment({
      saleId,
      date: new Date('2026-10-19T12:00:00'),
      amount: 500,
      note: 'First part',
    })

    await repositories.updateDebtPayment(paymentId, { amount: 700 })
    await expect(repositories.listDebtPayments()).resolves.toMatchObject([
      { id: paymentId, amount: 700, isDeleted: false },
    ])

    await repositories.softDeleteDebtPayment(paymentId)
    await expect(repositories.listDebtPayments()).resolves.toEqual([])
    await expect(
      repositories.listDebtPayments({ includeDeleted: true }),
    ).resolves.toMatchObject([{ id: paymentId, amount: 700, isDeleted: true }])
  })

  it('protects payment history when a credit sale is edited or removed', async () => {
    await repositories.createDebtPayment({
      saleId,
      date: new Date('2026-10-19T12:00:00'),
      amount: 500,
      note: '',
    })

    await expect(
      repositories.updateSale(saleId, { paymentMethod: 'cash' }),
    ).rejects.toThrow('has payments')
    await expect(
      repositories.updateSale(saleId, { quantity: 1, unitPrice: 400 }),
    ).rejects.toThrow('do not reduce it below the amount paid')
    await expect(repositories.softDeleteSale(saleId)).rejects.toThrow(
      'has debt payments',
    )
  })

  it('rejects editing a payment above the remaining balance', async () => {
    const firstPayment = await repositories.createDebtPayment({
      saleId,
      date: new Date('2026-10-19T12:00:00'),
      amount: 1000,
      note: '',
    })
    await repositories.createDebtPayment({
      saleId,
      date: new Date('2026-10-20T12:00:00'),
      amount: 500,
      note: '',
    })

    await expect(
      repositories.updateDebtPayment(firstPayment, { amount: 1501 }),
    ).rejects.toThrow('more than the amount still owed')
  })
})
