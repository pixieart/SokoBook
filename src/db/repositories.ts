import type { Table } from 'dexie'
import { db, SokoBookDatabase } from './database'
import type {
  Batch,
  BatchChanges,
  BatchItem,
  BatchItemChanges,
  BatchItemInput,
  DebtPayment,
  DebtPaymentChanges,
  IncomingDelivery,
  IncomingDeliveryItem,
  Expense,
  ExpenseChanges,
  NewBatch,
  NewDebtPayment,
  NewExpense,
  NewOwnerWithdrawal,
  NewSale,
  OwnerWithdrawal,
  OwnerWithdrawalChanges,
  RestockOrder,
  PackingListColumnMapping,
  PackingListPhoto,
  PackingListFile,
  Sale,
  SaleChanges,
  Settings,
  SupplierImportPreferences,
} from './types'
import { PACKING_LIST_FILE_SIZE_LIMIT } from './types'

interface ListOptions {
  includeDeleted?: boolean
}

export type NewRestockOrder = Pick<RestockOrder, 'itemId' | 'suggestedQuantity'>

export type NewIncomingDelivery = Omit<
  IncomingDelivery,
  'id' | 'status' | 'isDeleted' | 'duplicateImport'
> & {
  rows: Omit<IncomingDeliveryItem, 'id' | 'deliveryId'>[]
  confirmDuplicate?: boolean
}

export interface ReceivedDeliveryItemInput {
  id: number
  receivedQuantity: number
  sellingPrice: number
  piecesPerUnit?: number
  matchedItemId?: number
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

/**
 * Two live stock lines with the same code split that item's sales between
 * them, so each one looks emptier than the shelf really is. A code is scoped
 * to its supplier and section, because the same short code is reused by
 * different wholesalers and across menswear/womenswear.
 */
export const DUPLICATE_CODE_ERROR = 'DUPLICATE_ITEM_CODE'

function codeScope(
  item: Pick<BatchItem, 'code' | 'supplierKey' | 'supplierSection'>,
) {
  const code = item.code?.replace(/\s+/g, '').toLocaleUpperCase()
  if (!code) return null
  const supplier = item.supplierKey?.trim().toLocaleLowerCase() ?? ''
  const section = item.supplierSection?.trim().toLocaleLowerCase() ?? ''
  return { code, supplier, section }
}

function sameScope(
  left: ReturnType<typeof codeScope>,
  right: ReturnType<typeof codeScope>,
): boolean {
  return Boolean(
    left &&
    right &&
    left.code === right.code &&
    left.supplier === right.supplier &&
    left.section === right.section,
  )
}

async function assertCodesAreNotDuplicated(
  database: SokoBookDatabase,
  inputs: readonly BatchItemInput[],
  ignoreIds: readonly number[] = [],
): Promise<void> {
  const wanted = inputs
    .map((input) => codeScope(input))
    .filter((scope): scope is NonNullable<typeof scope> => scope !== null)
  if (wanted.length === 0) return

  // Collisions inside the same request (one import, two rows) count too.
  for (let index = 0; index < wanted.length; index += 1) {
    if (
      wanted.slice(index + 1).some((other) => sameScope(wanted[index], other))
    ) {
      throw new Error(DUPLICATE_CODE_ERROR)
    }
  }

  const existing = await database.batchItems.toArray()
  const ignored = new Set(ignoreIds)
  for (const scope of wanted) {
    const clash = existing.find(
      (item) =>
        !item.isDeleted &&
        !ignored.has(item.id) &&
        sameScope(codeScope(item), scope),
    )
    if (clash) throw new Error(DUPLICATE_CODE_ERROR)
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

function makeItemRecord(
  batchId: number,
  input: BatchItemInput,
): Omit<BatchItem, 'id'> {
  const quantityRemaining = validateBatchItem(input)
  return {
    ...input,
    ...(input.code ? { code: input.code.trim().toLocaleUpperCase() } : {}),
    batchId,
    quantityRemaining,
    isDeleted: false,
  }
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
          await assertCodesAreNotDuplicated(database, inputs)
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
          // Editing a code must not land on one another item already uses.
          await assertCodesAreNotDuplicated(database, [merged], [id])
          await database.batchItems.update(id, {
            ...changes,
            ...(changes.code !== undefined
              ? { code: changes.code.trim().toLocaleUpperCase() }
              : {}),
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

    /**
     * Keeps the spreadsheet a batch's stock came from, so a price can always be
     * traced back to the supplier's own file. Oversized files are skipped
     * rather than allowed to fill a phone's storage.
     */
    async attachPackingListFile(
      batchId: number,
      file: File,
      rowsImported: number,
    ): Promise<number | null> {
      const batch = requireRecord(
        await database.batches.get(batchId),
        'Batch not found.',
      )
      if (batch.isDeleted) {
        throw new Error('Files cannot be attached to a deleted batch.')
      }
      if (file.size > PACKING_LIST_FILE_SIZE_LIMIT) {
        return null
      }
      return database.packingListFiles.add({
        batchId,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        rowsImported,
        data: file,
        createdAt: new Date(),
      })
    },

    async listPackingListFiles(batchId: number): Promise<PackingListFile[]> {
      return database.packingListFiles
        .where('batchId')
        .equals(batchId)
        .reverse()
        .sortBy('createdAt')
    },

    async deletePackingListFile(id: number): Promise<void> {
      await database.packingListFiles.delete(id)
    },

    async savePackingListMapping(
      mapping: PackingListColumnMapping,
    ): Promise<void> {
      await database.packingListMappings.put({ id: 1, mapping })
    },

    async getPackingListMapping(): Promise<PackingListColumnMapping> {
      return (await database.packingListMappings.get(1))?.mapping ?? {}
    },

    async saveSupplierImportPreferences(
      preferences: SupplierImportPreferences,
    ): Promise<void> {
      const supplierKey = preferences.supplierKey.trim().toLocaleLowerCase()
      if (!supplierKey) {
        throw new Error('Enter the supplier name before saving preferences.')
      }
      await database.supplierImportPreferences.put({
        ...preferences,
        supplierKey,
        id: supplierKey,
      })
    },

    async getSupplierImportPreferences(
      supplier: string,
    ): Promise<SupplierImportPreferences | undefined> {
      const supplierKey = supplier.trim().toLocaleLowerCase()
      if (!supplierKey) return undefined
      const preferences =
        await database.supplierImportPreferences.get(supplierKey)
      if (!preferences) return undefined
      return {
        supplierKey: preferences.supplierKey,
        supplier: preferences.supplier,
        mapping: preferences.mapping,
        itemNames: preferences.itemNames,
      }
    },

    async createIncomingDelivery(input: NewIncomingDelivery): Promise<number> {
      if (!input.supplier.trim()) {
        throw new Error('Enter the supplier name.')
      }
      if (!input.reference.trim()) {
        throw new Error('Enter a delivery reference.')
      }
      if (!input.fingerprint) {
        throw new Error('This file could not be checked for duplicates.')
      }
      if (input.rows.length === 0) {
        throw new Error('This delivery has no item rows to save.')
      }
      const { rows, confirmDuplicate = false, ...delivery } = input
      return database.transaction(
        'rw',
        database.incomingDeliveries,
        database.incomingDeliveryItems,
        async () => {
          const existingFile = await database.incomingDeliveries
            .where('fingerprint')
            .equals(input.fingerprint)
            .filter((record) => !record.isDeleted)
            .first()
          if (existingFile && !confirmDuplicate) {
            throw new Error(
              'This file was already imported. Confirm if you still want to save it again.',
            )
          }
          const deliveryId = await database.incomingDeliveries.add({
            ...delivery,
            supplierKey: delivery.supplier.trim().toLocaleLowerCase(),
            reference: delivery.reference.trim(),
            duplicateImport: Boolean(existingFile && confirmDuplicate),
            status: 'pending',
            isDeleted: false,
          })
          await database.incomingDeliveryItems.bulkAdd(
            rows.map((row) => ({
              ...row,
              deliveryId,
            })),
          )
          return deliveryId
        },
      )
    },

    async listIncomingDeliveries(
      options: ListOptions = {},
    ): Promise<IncomingDelivery[]> {
      return database.incomingDeliveries
        .toArray()
        .then((deliveries) =>
          deliveries
            .filter((delivery) => options.includeDeleted || !delivery.isDeleted)
            .sort((left, right) => right.date.getTime() - left.date.getTime()),
        )
    },

    async getIncomingDelivery(
      id: number,
    ): Promise<IncomingDelivery | undefined> {
      return database.incomingDeliveries.get(id)
    },

    async listIncomingDeliveryItems(
      deliveryId: number,
    ): Promise<IncomingDeliveryItem[]> {
      return database.incomingDeliveryItems
        .where('deliveryId')
        .equals(deliveryId)
        .toArray()
    },

    async receiveIncomingDelivery(
      id: number,
      receivedRows: ReceivedDeliveryItemInput[],
    ): Promise<number> {
      return database.transaction(
        'rw',
        database.incomingDeliveries,
        database.incomingDeliveryItems,
        database.restockOrders,
        database.batches,
        database.batchItems,
        async () => {
          const delivery = requireRecord(
            await database.incomingDeliveries.get(id),
            'Incoming delivery not found.',
          )
          if (delivery.isDeleted || delivery.status !== 'pending') {
            throw new Error('This delivery has already been received.')
          }
          const listedRows = await database.incomingDeliveryItems
            .where('deliveryId')
            .equals(id)
            .toArray()
          if (listedRows.length !== receivedRows.length) {
            throw new Error('Check every delivery item before receiving.')
          }
          const receivedById = new Map(receivedRows.map((row) => [row.id, row]))
          const batchId = await database.batches.add({
            name: delivery.reference,
            supplier: delivery.supplier,
            buyDate: delivery.date,
            costTotal: delivery.totalCost,
            notes: [
              delivery.containerNumber
                ? `Container: ${delivery.containerNumber}`
                : '',
              delivery.sealNumber ? `Seal: ${delivery.sealNumber}` : '',
              `Delivery ID: ${delivery.id}`,
            ]
              .filter(Boolean)
              .join(' · '),
            unit: delivery.quantityUnit,
            isDeleted: false,
          })

          for (const listedRow of listedRows) {
            const received = receivedById.get(listedRow.id)
            if (!received) {
              throw new Error('A delivery item is missing its received count.')
            }
            validateMoney(received.receivedQuantity, 'Received quantity')
            if (
              !Number.isInteger(received.receivedQuantity) ||
              !Number.isFinite(received.receivedQuantity)
            ) {
              throw new Error('Received quantity must be a whole number.')
            }
            validateMoney(received.sellingPrice, 'Selling price')
            const unitMultiplier =
              delivery.quantityUnit === 'bale' ? received.piecesPerUnit : 1
            if (
              unitMultiplier === undefined ||
              !Number.isInteger(unitMultiplier) ||
              unitMultiplier <= 0
            ) {
              throw new Error('Enter pieces per bale before receiving.')
            }
            const stockQuantity = received.receivedQuantity * unitMultiplier
            const buyingPricePerStockUnit =
              listedRow.buyingPrice / unitMultiplier
            if (
              stockQuantity > 0 &&
              received.sellingPrice < buyingPricePerStockUnit
            ) {
              throw new Error('Selling price must be at least BP per piece.')
            }
            const matchedItemId =
              received.matchedItemId ?? listedRow.matchedItemId

            if (matchedItemId !== undefined) {
              const existingItem = requireRecord(
                await database.batchItems.get(matchedItemId),
                'The matched stock item no longer exists.',
              )
              if (existingItem.isDeleted) {
                throw new Error('The matched stock item was deleted.')
              }
              if (stockQuantity > 0) {
                await database.batchItems.update(matchedItemId, {
                  quantity: existingItem.quantity + stockQuantity,
                  quantityRemaining:
                    existingItem.quantityRemaining + stockQuantity,
                  buyingPrice: buyingPricePerStockUnit,
                  sellingPrice: received.sellingPrice,
                  ...(listedRow.code
                    ? { code: listedRow.code.trim().toLocaleUpperCase() }
                    : {}),
                  name:
                    listedRow.hasDescription === false
                      ? existingItem.name
                      : listedRow.name,
                  category: listedRow.category,
                  supplierKey: delivery.supplierKey,
                  ...(listedRow.code
                    ? {
                        supplierCode: listedRow.code.trim().toLocaleUpperCase(),
                      }
                    : {}),
                  supplierSection: listedRow.section,
                })
              }
              const openOrders = await database.restockOrders
                .where('itemId')
                .equals(matchedItemId)
                .filter((order) => order.status === 'ordered')
                .toArray()
              await Promise.all(
                openOrders.map((order) =>
                  database.restockOrders.update(order.id, {
                    status: 'received',
                    receivedAt: delivery.date,
                  }),
                ),
              )
            } else if (stockQuantity > 0) {
              await database.batchItems.add({
                batchId,
                ...(listedRow.code
                  ? { code: listedRow.code.trim().toLocaleUpperCase() }
                  : {}),
                name: listedRow.name,
                category: listedRow.category,
                quantity: stockQuantity,
                quantityRemaining: stockQuantity,
                buyingPrice: buyingPricePerStockUnit,
                sellingPrice: received.sellingPrice,
                supplierKey: delivery.supplierKey,
                ...(listedRow.code
                  ? {
                      supplierCode: listedRow.code.trim().toLocaleUpperCase(),
                    }
                  : {}),
                supplierSection: listedRow.section,
                isDeleted: false,
              })
            }
            await database.incomingDeliveryItems.update(listedRow.id, {
              receivedQuantity: received.receivedQuantity,
              sellingPrice: received.sellingPrice,
              piecesPerUnit:
                delivery.quantityUnit === 'bale' ? unitMultiplier : undefined,
              matchedItemId,
            })
          }

          // Record the cost of what arrived, not the full quantity on the list.
          const receivedCost =
            delivery.extraCosts +
            listedRows.reduce((sum, row) => {
              const received = receivedById.get(row.id)
              return sum + (received?.receivedQuantity ?? 0) * row.buyingPrice
            }, 0)
          await database.batches.update(batchId, { costTotal: receivedCost })
          await database.incomingDeliveries.update(id, { status: 'received' })
          return batchId
        },
      )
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
            listPrice: item.sellingPrice,
            buyingPriceAtSale: item.buyingPrice,
            categoryAtSale: item.category,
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
        database.debtPayments,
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
          const activePayments = await database.debtPayments
            .where('saleId')
            .equals(id)
            .filter((payment) => !payment.isDeleted)
            .toArray()
          const paidAmount = activePayments.reduce(
            (total, payment) => total + payment.amount,
            0,
          )
          if (
            paidAmount > 0 &&
            (updatedSale.paymentMethod !== 'credit' ||
              getSaleTotal(updatedSale.quantity, updatedSale.unitPrice) <
                paidAmount)
          ) {
            throw new Error(
              'This credit sale has payments. Keep it as credit and do not reduce it below the amount paid.',
            )
          }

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
            listPrice:
              updatedSale.itemId === sale.itemId
                ? sale.listPrice
                : newItem.sellingPrice,
            buyingPriceAtSale:
              updatedSale.itemId === sale.itemId
                ? sale.buyingPriceAtSale
                : newItem.buyingPrice,
            categoryAtSale:
              updatedSale.itemId === sale.itemId
                ? sale.categoryAtSale
                : newItem.category,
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
        database.debtPayments,
        async () => {
          const sale = requireRecord(
            await database.sales.get(id),
            'Sale not found.',
          )
          if (sale.isDeleted) {
            return
          }
          const hasPayments = await database.debtPayments
            .where('saleId')
            .equals(id)
            .filter((payment) => !payment.isDeleted)
            .count()
          if (hasPayments > 0) {
            throw new Error(
              'This sale has debt payments. Keep it in your records.',
            )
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

    async createDebtPayment(input: NewDebtPayment): Promise<number> {
      validateMoney(input.amount, 'Payment')
      if (input.amount <= 0) {
        throw new Error('Payment must be more than zero.')
      }
      return database.transaction(
        'rw',
        database.sales,
        database.debtPayments,
        async () => {
          const sale = requireRecord(
            await database.sales.get(input.saleId),
            'Credit sale not found.',
          )
          if (sale.isDeleted || sale.paymentMethod !== 'credit') {
            throw new Error(
              'Payments can only be recorded for active credit sales.',
            )
          }
          const payments = await database.debtPayments
            .where('saleId')
            .equals(sale.id)
            .filter((payment) => !payment.isDeleted)
            .toArray()
          const paid = payments.reduce(
            (total, payment) => total + payment.amount,
            0,
          )
          if (input.amount > sale.total - paid) {
            throw new Error('Payment is more than the amount still owed.')
          }
          return database.debtPayments.add({
            ...input,
            note: input.note.trim(),
            isDeleted: false,
          })
        },
      )
    },

    listDebtPayments(options: ListOptions = {}): Promise<DebtPayment[]> {
      return database.debtPayments
        .toArray()
        .then((payments) =>
          payments
            .filter((payment) => options.includeDeleted || !payment.isDeleted)
            .sort((left, right) => right.date.getTime() - left.date.getTime()),
        )
    },

    async updateDebtPayment(
      id: number,
      changes: DebtPaymentChanges,
    ): Promise<void> {
      if (changes.amount !== undefined) {
        validateMoney(changes.amount, 'Payment')
        if (changes.amount <= 0) {
          throw new Error('Payment must be more than zero.')
        }
      }
      await database.transaction(
        'rw',
        database.sales,
        database.debtPayments,
        async () => {
          const payment = requireRecord(
            await database.debtPayments.get(id),
            'Payment not found.',
          )
          if (payment.isDeleted) {
            throw new Error('Deleted payments cannot be edited.')
          }
          const sale = requireRecord(
            await database.sales.get(payment.saleId),
            'Credit sale not found.',
          )
          const payments = await database.debtPayments
            .where('saleId')
            .equals(sale.id)
            .filter((record) => !record.isDeleted)
            .toArray()
          const paidExcludingThis = payments
            .filter((record) => record.id !== id)
            .reduce((total, record) => total + record.amount, 0)
          if (
            paidExcludingThis + (changes.amount ?? payment.amount) >
            sale.total
          ) {
            throw new Error('Payment is more than the amount still owed.')
          }
          await database.debtPayments.update(id, {
            ...changes,
            ...(changes.note === undefined
              ? {}
              : { note: changes.note.trim() }),
          })
        },
      )
    },

    async softDeleteDebtPayment(id: number): Promise<void> {
      const payment = requireRecord(
        await database.debtPayments.get(id),
        'Payment not found.',
      )
      if (!payment.isDeleted) {
        await database.debtPayments.update(id, { isDeleted: true })
      }
    },

    async markRestockOrdered(input: NewRestockOrder): Promise<number> {
      validatePositiveQuantity(input.suggestedQuantity)
      const item = requireRecord(
        await database.batchItems.get(input.itemId),
        'Batch item not found.',
      )
      if (item.isDeleted) {
        throw new Error('Deleted items cannot be ordered.')
      }
      const pending = await database.restockOrders
        .where('itemId')
        .equals(input.itemId)
        .filter((order) => order.status === 'ordered')
        .first()
      if (pending) {
        await database.restockOrders.update(pending.id, {
          suggestedQuantity: input.suggestedQuantity,
          orderedAt: new Date(),
        })
        return pending.id
      }
      return database.restockOrders.add({
        ...input,
        status: 'ordered',
        orderedAt: new Date(),
      })
    },

    async listRestockOrders(): Promise<RestockOrder[]> {
      return database.restockOrders.toArray()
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
      if (settings.largerText !== undefined) {
        values.largerText = settings.largerText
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
  createDebtPayment,
  listDebtPayments,
  updateDebtPayment,
  softDeleteDebtPayment,
  markRestockOrdered,
  listRestockOrders,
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
  DebtPayment,
  Settings,
} from './types'
