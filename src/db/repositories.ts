import type { Table } from 'dexie'
import { db, SokoBookDatabase } from './database'
import type {
  Batch,
  BatchChanges,
  Expense,
  ExpenseChanges,
  NewBatch,
  NewExpense,
  NewOwnerWithdrawal,
  NewSale,
  OwnerWithdrawal,
  OwnerWithdrawalChanges,
  Sale,
  SaleChanges,
  Settings,
} from './types'

interface ListOptions {
  includeDeleted?: boolean
}

type SoftDeletable = { id: number; date: Date; isDeleted: boolean }
type NewSoftDeletable<T extends SoftDeletable> = Omit<T, 'id' | 'isDeleted'>
type Changes<T extends SoftDeletable> = Partial<Omit<T, 'id' | 'isDeleted'>>
type InsertRecord<T extends SoftDeletable> = Omit<T, 'id'> & { id?: number }
type AutoIdTable<T extends SoftDeletable> = Table<T, number, InsertRecord<T>>

function requireRecord<T>(record: T | undefined, message: string): T {
  if (!record) {
    throw new Error(message)
  }

  return record
}

function validatePositiveQuantity(quantity: number): void {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('Quantity must be a positive number.')
  }
}

function validateMoney(amount: number, label: string): void {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`${label} must be a non-negative number.`)
  }
}

async function listRecords<T extends SoftDeletable>(
  table: AutoIdTable<T>,
  options: ListOptions = {},
): Promise<T[]> {
  const records = await table.toArray()
  return records
    .filter((record) => options.includeDeleted || !record.isDeleted)
    .sort((left, right) => right.date.getTime() - left.date.getTime())
}

function createSimpleRepository<T extends SoftDeletable>(
  table: AutoIdTable<T>,
) {
  return {
    create(record: NewSoftDeletable<T>): Promise<number> {
      return table.add({ ...record, isDeleted: false } as InsertRecord<T>)
    },

    async update(id: number, changes: Changes<T>): Promise<void> {
      const existing = requireRecord(await table.get(id), 'Record not found.')
      if (existing.isDeleted) {
        throw new Error('Deleted records cannot be edited.')
      }
      await table.update(id, (record) => {
        Object.assign(record, changes)
      })
    },

    async softDelete(id: number): Promise<void> {
      const existing = requireRecord(await table.get(id), 'Record not found.')
      if (!existing.isDeleted) {
        await table.update(id, (record) => {
          record.isDeleted = true
        })
      }
    },

    list: (options?: ListOptions): Promise<T[]> => listRecords(table, options),
  }
}

function getSaleTotal(quantity: number, unitPrice: number): number {
  // Sales totals are whole Kenyan shillings, even when quantity is fractional.
  return Math.round(quantity * unitPrice)
}

export function createRepositories(database: SokoBookDatabase) {
  const expenses = createSimpleRepository<Expense>(database.expenses)
  const withdrawals = createSimpleRepository<OwnerWithdrawal>(
    database.ownerWithdrawals,
  )

  return {
    async createBatch(input: NewBatch): Promise<number> {
      const quantityRemaining = input.quantityRemaining ?? input.quantity
      if (
        !Number.isFinite(input.quantity) ||
        input.quantity <= 0 ||
        !Number.isFinite(quantityRemaining) ||
        quantityRemaining < 0 ||
        quantityRemaining > input.quantity
      ) {
        throw new Error('Remaining quantity must be between zero and quantity.')
      }
      validateMoney(input.costTotal, 'Cost')

      return database.batches.add({
        ...input,
        quantityRemaining,
        isDeleted: false,
      })
    },

    async updateBatch(id: number, changes: BatchChanges): Promise<void> {
      await database.transaction('rw', database.batches, async () => {
        const batch = requireRecord(
          await database.batches.get(id),
          'Batch not found.',
        )
        if (batch.isDeleted) {
          throw new Error('Deleted batches cannot be edited.')
        }

        const soldQuantity = batch.quantity - batch.quantityRemaining
        const quantity = changes.quantity ?? batch.quantity
        if (!Number.isFinite(quantity) || quantity < soldQuantity) {
          throw new Error('Batch quantity cannot be less than quantity sold.')
        }
        if (soldQuantity > 0 && changes.unit && changes.unit !== batch.unit) {
          throw new Error(
            'The unit cannot be changed after stock has been sold.',
          )
        }
        if (changes.costTotal !== undefined) {
          validateMoney(changes.costTotal, 'Cost')
        }

        await database.batches.update(id, {
          ...changes,
          quantity,
          quantityRemaining: quantity - soldQuantity,
        })
      })
    },

    async softDeleteBatch(id: number): Promise<void> {
      await database.transaction(
        'rw',
        database.batches,
        database.sales,
        async () => {
          const batch = requireRecord(
            await database.batches.get(id),
            'Batch not found.',
          )
          if (batch.isDeleted) {
            return
          }
          const activeSales = await database.sales
            .where('batchId')
            .equals(id)
            .filter((sale) => !sale.isDeleted)
            .count()
          if (activeSales > 0) {
            throw new Error(
              'Delete this batch’s sales before deleting the batch.',
            )
          }
          await database.batches.update(id, { isDeleted: true })
        },
      )
    },

    listBatches(options: ListOptions = {}): Promise<Batch[]> {
      return database.batches
        .toArray()
        .then((records) =>
          records
            .filter((batch) => options.includeDeleted || !batch.isDeleted)
            .sort(
              (left, right) => right.buyDate.getTime() - left.buyDate.getTime(),
            ),
        )
    },

    async createSale(input: NewSale): Promise<number> {
      validatePositiveQuantity(input.quantity)
      validateMoney(input.unitPrice, 'Unit price')

      return database.transaction(
        'rw',
        database.batches,
        database.sales,
        async () => {
          const batch = requireRecord(
            await database.batches.get(input.batchId),
            'Batch not found.',
          )
          if (batch.isDeleted) {
            throw new Error('Sales cannot be recorded for a deleted batch.')
          }
          if (input.quantity > batch.quantityRemaining) {
            throw new Error('Sale quantity exceeds stock remaining.')
          }

          await database.batches.update(batch.id, {
            quantityRemaining: batch.quantityRemaining - input.quantity,
          })
          return database.sales.add({
            ...input,
            total: getSaleTotal(input.quantity, input.unitPrice),
            isDeleted: false,
          })
        },
      )
    },

    async updateSale(id: number, changes: SaleChanges): Promise<void> {
      await database.transaction(
        'rw',
        database.batches,
        database.sales,
        async () => {
          const sale = requireRecord(
            await database.sales.get(id),
            'Sale not found.',
          )
          if (sale.isDeleted) {
            throw new Error('Deleted sales cannot be edited.')
          }

          const updatedSale = { ...sale, ...changes }
          validatePositiveQuantity(updatedSale.quantity)
          validateMoney(updatedSale.unitPrice, 'Unit price')

          const originalBatch = requireRecord(
            await database.batches.get(sale.batchId),
            'The sale’s batch no longer exists.',
          )
          const newBatch =
            updatedSale.batchId === sale.batchId
              ? originalBatch
              : requireRecord(
                  await database.batches.get(updatedSale.batchId),
                  'Batch not found.',
                )
          if (newBatch.isDeleted) {
            throw new Error('Sales cannot be recorded for a deleted batch.')
          }

          const availableInNewBatch =
            newBatch.quantityRemaining +
            (newBatch.id === originalBatch.id ? sale.quantity : 0)
          if (updatedSale.quantity > availableInNewBatch) {
            throw new Error('Sale quantity exceeds stock remaining.')
          }

          if (newBatch.id !== originalBatch.id) {
            // Restore the original stock before deducting from the new batch.
            await database.batches.update(originalBatch.id, {
              quantityRemaining:
                originalBatch.quantityRemaining + sale.quantity,
            })
          }
          await database.batches.update(newBatch.id, {
            quantityRemaining: availableInNewBatch - updatedSale.quantity,
          })
          await database.sales.update(id, {
            ...changes,
            total: getSaleTotal(updatedSale.quantity, updatedSale.unitPrice),
          })
        },
      )
    },

    async softDeleteSale(id: number): Promise<void> {
      await database.transaction(
        'rw',
        database.batches,
        database.sales,
        async () => {
          const sale = requireRecord(
            await database.sales.get(id),
            'Sale not found.',
          )
          if (sale.isDeleted) {
            return
          }
          const batch = requireRecord(
            await database.batches.get(sale.batchId),
            'The sale’s batch no longer exists.',
          )
          await database.batches.update(batch.id, {
            quantityRemaining: batch.quantityRemaining + sale.quantity,
          })
          await database.sales.update(id, { isDeleted: true })
        },
      )
    },

    listSales(options: ListOptions = {}): Promise<Sale[]> {
      return listRecords(database.sales, options)
    },

    createExpense(input: NewExpense): Promise<number> {
      validateMoney(input.amount, 'Expense')
      return expenses.create(input)
    },

    updateExpense(id: number, changes: ExpenseChanges): Promise<void> {
      if (changes.amount !== undefined) {
        validateMoney(changes.amount, 'Expense')
      }
      return expenses.update(id, changes)
    },

    softDeleteExpense: expenses.softDelete,
    listExpenses: expenses.list,

    createOwnerWithdrawal(input: NewOwnerWithdrawal): Promise<number> {
      validateMoney(input.amount, 'Withdrawal')
      return withdrawals.create(input)
    },

    updateOwnerWithdrawal(
      id: number,
      changes: OwnerWithdrawalChanges,
    ): Promise<void> {
      if (changes.amount !== undefined) {
        validateMoney(changes.amount, 'Withdrawal')
      }
      return withdrawals.update(id, changes)
    },

    softDeleteOwnerWithdrawal: withdrawals.softDelete,
    listOwnerWithdrawals: withdrawals.list,

    async createSettings(settings: Settings): Promise<void> {
      await database.settings.add({ ...settings, id: 1, isDeleted: false })
    },

    async updateSettings(changes: Partial<Settings>): Promise<void> {
      const settings = requireRecord(
        await database.settings.get(1),
        'Settings not found.',
      )
      if (settings.isDeleted) {
        throw new Error('Deleted settings cannot be edited.')
      }
      await database.settings.update(1, changes)
    },

    async softDeleteSettings(): Promise<void> {
      const settings = requireRecord(
        await database.settings.get(1),
        'Settings not found.',
      )
      if (!settings.isDeleted) {
        await database.settings.update(1, { isDeleted: true })
      }
    },

    async listSettings(options: ListOptions = {}): Promise<Settings[]> {
      const settings = await database.settings.get(1)
      if (!settings || (settings.isDeleted && !options.includeDeleted)) {
        return []
      }
      const values: Settings = { language: settings.language }
      if (settings.weeklyPayYourself !== undefined) {
        values.weeklyPayYourself = settings.weeklyPayYourself
      }
      if (settings.pin !== undefined) {
        values.pin = settings.pin
      }
      return [values]
    },
  }
}

export const repositories = createRepositories(db)
export type Repositories = ReturnType<typeof createRepositories>

export const {
  createBatch,
  updateBatch,
  softDeleteBatch,
  listBatches,
  createSale,
  updateSale,
  softDeleteSale,
  listSales,
  createExpense,
  updateExpense,
  softDeleteExpense,
  listExpenses,
  createOwnerWithdrawal,
  updateOwnerWithdrawal,
  softDeleteOwnerWithdrawal,
  listOwnerWithdrawals,
  createSettings,
  updateSettings,
  softDeleteSettings,
  listSettings,
} = repositories

export type { Batch, Expense, OwnerWithdrawal, Sale, Settings } from './types'
