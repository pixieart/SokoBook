import Dexie, { type EntityTable } from 'dexie'
import type {
  Batch,
  BatchItem,
  DebtPayment,
  Expense,
  IncomingDelivery,
  IncomingDeliveryItem,
  OwnerWithdrawal,
  RestockOrder,
  PackingListColumnMapping,
  PackingListFile,
  PackingListPhoto,
  Sale,
  Settings,
  SupplierImportPreferences,
} from './types'

interface StoredSettings extends Settings {
  id: 1
  isDeleted: boolean
}

interface StoredPackingListMapping {
  id: 1
  mapping: PackingListColumnMapping
}

interface StoredSupplierImportPreferences extends SupplierImportPreferences {
  id: string
}

interface LegacyRecord extends Record<string, unknown> {
  id?: number
}

export class SokoBookDatabase extends Dexie {
  stock!: EntityTable<LegacyRecord, 'id'>
  money!: EntityTable<LegacyRecord, 'id'>
  batches!: EntityTable<Batch, 'id'>
  batchItems!: EntityTable<BatchItem, 'id'>
  sales!: EntityTable<Sale, 'id'>
  expenses!: EntityTable<Expense, 'id'>
  ownerWithdrawals!: EntityTable<OwnerWithdrawal, 'id'>
  settings!: EntityTable<StoredSettings, 'id'>
  packingListPhotos!: EntityTable<PackingListPhoto, 'id'>
  packingListFiles!: EntityTable<PackingListFile, 'id'>
  packingListMappings!: EntityTable<StoredPackingListMapping, 'id'>
  incomingDeliveries!: EntityTable<IncomingDelivery, 'id'>
  incomingDeliveryItems!: EntityTable<IncomingDeliveryItem, 'id'>
  supplierImportPreferences!: EntityTable<StoredSupplierImportPreferences, 'id'>
  restockOrders!: EntityTable<RestockOrder, 'id'>
  debtPayments!: EntityTable<DebtPayment, 'id'>

  constructor(name = 'soko-book') {
    super(name)

    this.version(1).stores({
      stock: '++id',
      sales: '++id',
      money: '++id',
    })

    this.version(2).stores({
      batches: '++id, isDeleted, buyDate',
      sales: '++id, date, batchId, isDeleted',
      expenses: '++id, date, category, isDeleted',
      ownerWithdrawals: '++id, date, isDeleted',
      settings: 'id, isDeleted',
      stock: '++id',
      money: '++id',
    })

    this.version(3)
      .stores({
        batches: '++id, isDeleted, buyDate',
        batchItems: '++id, batchId, isDeleted',
        sales: '++id, date, batchId, itemId, isDeleted',
        expenses: '++id, date, category, isDeleted',
        ownerWithdrawals: '++id, date, isDeleted',
        settings: 'id, isDeleted',
        stock: '++id',
        money: '++id',
      })
      .upgrade(async (transaction) => {
        const batches = await transaction.table('batches').toArray()
        const sales = transaction.table('sales')
        const items = transaction.table('batchItems')

        for (const batch of batches) {
          const quantity =
            typeof batch.quantity === 'number' && batch.quantity > 0
              ? batch.quantity
              : 1
          const quantityRemaining =
            typeof batch.quantityRemaining === 'number'
              ? Math.max(0, Math.min(quantity, batch.quantityRemaining))
              : quantity
          const buyingPrice =
            typeof batch.costTotal === 'number' && quantity > 0
              ? batch.costTotal / quantity
              : 0
          const itemId = await items.add({
            batchId: batch.id,
            name: 'Whole bale',
            category:
              typeof batch.category === 'string' ? batch.category : 'other',
            quantity,
            quantityRemaining,
            buyingPrice,
            sellingPrice:
              typeof batch.sellingPricePerUnit === 'number'
                ? batch.sellingPricePerUnit
                : 0,
            isDeleted: Boolean(batch.isDeleted),
          })

          await sales.where('batchId').equals(batch.id).modify({ itemId })
          delete batch.category
          delete batch.quantity
          delete batch.quantityRemaining
          delete batch.sellingPricePerUnit
          await transaction.table('batches').put(batch)
        }
      })

    this.version(4).stores({
      batches: '++id, isDeleted, buyDate',
      batchItems: '++id, batchId, isDeleted',
      sales: '++id, date, batchId, itemId, isDeleted',
      expenses: '++id, date, category, isDeleted',
      ownerWithdrawals: '++id, date, isDeleted',
      settings: 'id, isDeleted',
      packingListPhotos: '++id, batchId, createdAt',
      packingListMappings: 'id',
      stock: '++id',
      money: '++id',
    })

    this.version(5)
      .stores({
        batches: '++id, isDeleted, buyDate',
        batchItems:
          '++id, batchId, isDeleted, [supplierKey+supplierSection+supplierCode]',
        sales: '++id, date, batchId, itemId, isDeleted',
        expenses: '++id, date, category, isDeleted',
        ownerWithdrawals: '++id, date, isDeleted',
        settings: 'id, isDeleted',
        packingListPhotos: '++id, batchId, createdAt',
        packingListMappings: 'id',
        incomingDeliveries:
          '++id, supplierKey, reference, date, fingerprint, status, isDeleted',
        incomingDeliveryItems: '++id, deliveryId, matchedItemId',
        supplierImportPreferences: 'id, &supplierKey',
        stock: '++id',
        money: '++id',
      })
      .upgrade(async (transaction) => {
        const sales = transaction.table('sales')
        const items = transaction.table('batchItems')
        const saleRecords = await sales.toArray()
        for (const sale of saleRecords) {
          const item = await items.get(sale.itemId)
          await sales.update(sale.id, {
            listPrice:
              typeof item?.sellingPrice === 'number' ? item.sellingPrice : 0,
          })
        }
      })

    this.version(6)
      .stores({
        batches: '++id, isDeleted, buyDate',
        batchItems:
          '++id, batchId, isDeleted, [supplierKey+supplierSection+supplierCode]',
        sales: '++id, date, batchId, itemId, isDeleted',
        expenses: '++id, date, category, isDeleted',
        ownerWithdrawals: '++id, date, isDeleted',
        settings: 'id, isDeleted',
        packingListPhotos: '++id, batchId, createdAt',
        packingListMappings: 'id',
        incomingDeliveries:
          '++id, supplierKey, reference, date, fingerprint, status, isDeleted',
        incomingDeliveryItems: '++id, deliveryId, matchedItemId',
        supplierImportPreferences: 'id, &supplierKey',
        restockOrders: '++id, itemId, status, orderedAt',
        stock: '++id',
        money: '++id',
      })
      .upgrade(async (transaction) => {
        const sales = transaction.table('sales')
        const items = transaction.table('batchItems')
        const saleRecords = await sales.toArray()
        for (const sale of saleRecords) {
          const item = await items.get(sale.itemId)
          await sales.update(sale.id, {
            buyingPriceAtSale:
              typeof item?.buyingPrice === 'number' ? item.buyingPrice : 0,
          })
        }
      })

    this.version(7)
      .stores({
        batches: '++id, isDeleted, buyDate',
        batchItems:
          '++id, batchId, isDeleted, [supplierKey+supplierSection+supplierCode]',
        sales: '++id, date, batchId, itemId, isDeleted',
        expenses: '++id, date, category, isDeleted',
        ownerWithdrawals: '++id, date, isDeleted',
        settings: 'id, isDeleted',
        packingListPhotos: '++id, batchId, createdAt',
        packingListMappings: 'id',
        incomingDeliveries:
          '++id, date, supplierKey, status, fingerprint, isDeleted',
        incomingDeliveryItems: '++id, deliveryId, matchedItemId',
        restockOrders: '++id, itemId, status, orderedAt',
        supplierImportPreferences: 'id, supplierKey',
        stock: '++id',
        money: '++id',
      })
      .upgrade(async (transaction) => {
        const sales = transaction.table('sales')
        const items = transaction.table('batchItems')
        const saleRecords = await sales.toArray()
        for (const sale of saleRecords) {
          const item = await items.get(sale.itemId)
          await sales.update(sale.id, {
            categoryAtSale:
              typeof item?.category === 'string' ? item.category : 'Other',
          })
        }
      })

    this.version(8).stores({
      batches: '++id, isDeleted, buyDate',
      batchItems:
        '++id, batchId, isDeleted, [supplierKey+supplierSection+supplierCode]',
      sales: '++id, date, batchId, itemId, isDeleted',
      expenses: '++id, date, category, isDeleted',
      ownerWithdrawals: '++id, date, isDeleted',
      settings: 'id, isDeleted',
      packingListPhotos: '++id, batchId, createdAt',
      packingListMappings: 'id',
      incomingDeliveries:
        '++id, date, supplierKey, status, fingerprint, isDeleted',
      incomingDeliveryItems: '++id, deliveryId, matchedItemId',
      restockOrders: '++id, itemId, status, orderedAt',
      supplierImportPreferences: 'id, supplierKey',
      debtPayments: '++id, saleId, date, isDeleted',
      stock: '++id',
      money: '++id',
    })

    // v9: keep the original imported spreadsheet alongside its batch.
    this.version(9).stores({
      batches: '++id, isDeleted, buyDate',
      batchItems:
        '++id, batchId, isDeleted, [supplierKey+supplierSection+supplierCode]',
      sales: '++id, date, batchId, itemId, isDeleted',
      expenses: '++id, date, category, isDeleted',
      ownerWithdrawals: '++id, date, isDeleted',
      settings: 'id, isDeleted',
      packingListPhotos: '++id, batchId, createdAt',
      packingListFiles: '++id, batchId, createdAt',
      packingListMappings: 'id',
      incomingDeliveries:
        '++id, date, supplierKey, status, fingerprint, isDeleted',
      incomingDeliveryItems: '++id, deliveryId, matchedItemId',
      restockOrders: '++id, itemId, status, orderedAt',
      supplierImportPreferences: 'id, supplierKey',
      debtPayments: '++id, saleId, date, isDeleted',
      stock: '++id',
      money: '++id',
    })
  }
}

export const db = new SokoBookDatabase()
