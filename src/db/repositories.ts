import type { Table } from 'dexie'
import { db, SokoBookDatabase } from './database'
import type {
  Batch,
  BatchChanges,
  BatchItem,
  BatchItemChanges,
  BatchItemInput,
  Expense,
  ExpenseChanges,
  NewBatch,
  NewExpense,
  NewOwnerWithdrawal,
  NewSale,
  OwnerWithdrawal,
  OwnerWithdrawalChanges,
  PackingListColumnMapping,
  PackingListPhoto,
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

function validateBatchItem(item: BatchItemInput): number {
  validatePositiveQuantity(item.quantity)
  const quantityRemaining = item.quantityRemaining ?? item.quantity
  if (
    !Number.isFinite(quantityRemaining) ||
    quantityRemaining < 0 ||
    quantityRemaining > item.quantity
  ) {
    throw new Error('Remaining quantity must be between zero and quantity.')
  }
  validateMoney(item.buyingPrice, 'Buying price')
  validateMoney(item.sellingPrice, 'Selling price')
  if (item.marketPrice !== undefined) {
    validateMoney(item.marketPrice, 'Market price')
  }
  if (item.restockLevel !== undefined) {
    validateMoney(item.restockLevel, 'Restock level')
  }
  return quantityRemaining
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

function makeItemRecord(
  batchId: number,
  input: BatchItemInput,
): Omit<BatchItem, 'id'> {
  const quantityRemaining = validateBatchItem(input)
  return { ...input, batchId, quantityRemaining, isDeleted: false }
}

export function createRepositories(database: SokoBookDatabase) {
  const expenses = createSimpleRepository<Expense>(database.expenses)
  const withdrawals = createSimpleRepository<OwnerWithdrawal>(
    database.ownerWithdrawals,
  )

  return {
    async createBatch(input: NewBatch): Promise<number> {
      if (input.costTotal !== undefined) {
        validateMoney(input.costTotal, 'Cost')
      }
      const { items, ...batchInput } = input

      return database.transaction(
        'rw',
        database.batches,
        database.batchItems,
        async () => {
          const batchId = await database.batches.add({
            ...batchInput,
            isDeleted: false,
          })
          const batchItems = items?.length
            ? items
            : [
                {
                  name: 'Whole bale',
                  category: 'other',
                  quantity: 1,
                  buyingPrice: input.costTotal ?? 0,
                  sellingPrice: 0,
                },
              ]
          await database.batchItems.bulkAdd(
            batchItems.map((item) => makeItemRecord(batchId, item)),
          )
          return batchId
        },
      )
    },

    async updateBatch(id: number, changes: BatchChanges): Promise<void> {
      if (changes.costTotal !== undefined) {
        validateMoney(changes.costTotal, 'Cost')
      }
      const batch = requireRecord(
        await database.batches.get(id),
        'Batch not found.',
      )
      if (batch.isDeleted) {
        throw new Error('Deleted batches cannot be edited.')
      }
      await database.batches.update(id, changes)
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

    async createBatchItem(
      batchId: number,
      input: BatchItemInput,
    ): Promise<number> {
      return database.transaction(
        'rw',
        database.batches,
        database.batchItems,
        async () => {
          const batch = requireRecord(
            await database.batches.get(batchId),
            'Batch not found.',
          )
          if (batch.isDeleted) {
            throw new Error('Items cannot be added to a deleted batch.')
          }
          return database.batchItems.add(makeItemRecord(batchId, input))
        },
      )
    },

    async createBatchItems(
      batchId: number,
      inputs: BatchItemInput[],
    ): Promise<number[]> {
      if (inputs.length === 0) {
        throw new Error('Add at least one item before saving.')
      }
      const records = inputs.map((input) => makeItemRecord(batchId, input))
      return database.transaction(
        'rw',
        database.batches,
        database.batchItems,
        async () => {
          const batch = requireRecord(
            await database.batches.get(batchId),
            'Batch not found.',
          )
          if (batch.isDeleted) {
            throw new Error('Items cannot be added to a deleted batch.')
          }
          return database.batchItems.bulkAdd(records, { allKeys: true })
        },
      )
    },

    async updateBatchItem(
      id: number,
      changes: BatchItemChanges,
    ): Promise<void> {
      await database.transaction(
        'rw',
        database.batchItems,
        database.sales,
        async () => {
          const item = requireRecord(
            await database.batchItems.get(id),
            'Batch item not found.',
          )
          if (item.isDeleted) {
            throw new Error('Deleted batch items cannot be edited.')
          }
          const quantity = changes.quantity ?? item.quantity
          const soldQuantity = item.quantity - item.quantityRemaining
          if (!Number.isFinite(quantity) || quantity < soldQuantity) {
            throw new Error(
              'Item quantity cannot be less than quantity already sold.',
            )
          }
          const merged = { ...item, ...changes, quantity }
          validateBatchItem({
            ...merged,
            quantityRemaining: quantity - soldQuantity,
          })
          await database.batchItems.update(id, {
            ...changes,
            quantity,
            quantityRemaining: quantity - soldQuantity,
          })
        },
      )
    },

    async softDeleteBatchItem(id: number): Promise<void> {
      await database.transaction(
        'rw',
        database.batchItems,
        database.sales,
        async () => {
          const item = requireRecord(
            await database.batchItems.get(id),
            'Batch item not found.',
          )
          if (item.isDeleted) {
            return
          }
          const activeSales = await database.sales
            .where('itemId')
            .equals(id)
            .filter((sale) => !sale.isDeleted)
            .count()
          if (activeSales > 0) {
            throw new Error(
              'Delete this item’s sales before deleting the item.',
            )
          }
          await database.batchItems.update(id, { isDeleted: true })
        },
      )
    },

    async listBatchItems(
      batchId?: number,
      options: ListOptions = {},
    ): Promise<BatchItem[]> {
      const items =
        batchId === undefined
          ? await database.batchItems.toArray()
          : await database.batchItems.where('batchId').equals(batchId).toArray()
      const activeBatchIds = options.includeDeleted
        ? null
        : new Set(
            await database.batches
              .filter((batch) => !batch.isDeleted)
              .primaryKeys(),
          )
      return items
        .filter(
          (item) =>
            (options.includeDeleted || !item.isDeleted) &&
            (activeBatchIds === null || activeBatchIds.has(item.batchId)),
        )
        .sort((left, right) => left.name.localeCompare(right.name))
    },

    async attachPackingListPhoto(
      batchId: number,
      filename: string,
      image: Blob,
    ): Promise<number> {
      const batch = requireRecord(
        await database.batches.get(batchId),
        'Batch not found.',
      )
      if (batch.isDeleted) {
        throw new Error('Photos cannot be attached to a deleted batch.')
      }
      return database.packingListPhotos.add({
        batchId,
        filename,
        image,
        createdAt: new Date(),
      })
    },

    async listPackingListPhotos(batchId: number): Promise<PackingListPhoto[]> {
      return database.packingListPhotos
        .where('batchId')
        .equals(batchId)
        .reverse()
        .sortBy('createdAt')
    },

    async savePackingListMapping(
      mapping: PackingListColumnMapping,
    ): Promise<void> {
      await database.packingListMappings.put({ id: 1, mapping })
    },

    async getPackingListMapping(): Promise<PackingListColumnMapping> {
      return (await database.packingListMappings.get(1))?.mapping ?? {}
    },

    async createSale(input: NewSale): Promise<number> {
      validatePositiveQuantity(input.quantity)
      validateMoney(input.unitPrice, 'Unit price')

      return database.transaction(
        'rw',
        database.batches,
        database.batchItems,
        database.sales,
        async () => {
          const batch = requireRecord(
            await database.batches.get(input.batchId),
            'Batch not found.',
          )
          const item = requireRecord(
            await database.batchItems.get(input.itemId),
            'Batch item not found.',
          )
          if (batch.isDeleted || item.isDeleted || item.batchId !== batch.id) {
            throw new Error('This stock item is no longer available.')
          }
          if (input.quantity > item.quantityRemaining) {
            throw new Error('Sale quantity exceeds stock remaining.')
          }

          await database.batchItems.update(item.id, {
            quantityRemaining: item.quantityRemaining - input.quantity,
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
        database.batchItems,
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

          const originalItem = requireRecord(
            await database.batchItems.get(sale.itemId),
            'The sale’s stock item no longer exists.',
          )
          const newItem = requireRecord(
            await database.batchItems.get(updatedSale.itemId),
            'Batch item not found.',
          )
          const newBatch = requireRecord(
            await database.batches.get(newItem.batchId),
            'Batch not found.',
          )
          if (
            originalItem.isDeleted ||
            newItem.isDeleted ||
            newBatch.isDeleted ||
            updatedSale.batchId !== newItem.batchId
          ) {
            throw new Error('This stock item is no longer available.')
          }

          const availableInNewItem =
            newItem.quantityRemaining +
            (newItem.id === originalItem.id ? sale.quantity : 0)
          if (updatedSale.quantity > availableInNewItem) {
            throw new Error('Sale quantity exceeds stock remaining.')
          }

          if (newItem.id !== originalItem.id) {
            await database.batchItems.update(originalItem.id, {
              quantityRemaining: originalItem.quantityRemaining + sale.quantity,
            })
          }
          await database.batchItems.update(newItem.id, {
            quantityRemaining: availableInNewItem - updatedSale.quantity,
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
        database.batchItems,
        database.sales,
        async () => {
          const sale = requireRecord(
            await database.sales.get(id),
            'Sale not found.',
          )
          if (sale.isDeleted) {
            return
          }
          const item = requireRecord(
            await database.batchItems.get(sale.itemId),
            'The sale’s stock item no longer exists.',
          )
          await database.batchItems.update(item.id, {
            quantityRemaining: item.quantityRemaining + sale.quantity,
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
  createBatchItem,
  createBatchItems,
  updateBatchItem,
  softDeleteBatchItem,
  listBatchItems,
  attachPackingListPhoto,
  listPackingListPhotos,
  savePackingListMapping,
  getPackingListMapping,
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

export type {
  Batch,
  BatchItem,
  Expense,
  OwnerWithdrawal,
  Sale,
  Settings,
} from './types'
