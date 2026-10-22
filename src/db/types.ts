export interface Batch {
  id: number
  name: string
  unit?: BatchUnit
  supplier?: string
  buyDate: Date
  costTotal?: number
  notes: string
  isDeleted: boolean
}

export type BatchUnit = 'bale' | 'piece' | 'bundle'

export interface BatchItem {
  id: number
  batchId: number
  code?: string
  name: string
  category: string
  quantity: number
  quantityRemaining: number
  buyingPrice: number
  sellingPrice: number
  marketPrice?: number
  restockLevel?: number
  supplierKey?: string
  supplierCode?: string
  supplierSection?: string
  isDeleted: boolean
}

export type BatchItemInput = Omit<
  BatchItem,
  'id' | 'batchId' | 'isDeleted' | 'quantityRemaining'
> & {
  quantityRemaining?: number
}

export type BatchItemChanges = Partial<BatchItemInput>

export interface PackingListPhoto {
  id: number
  batchId: number
  filename: string
  image: Blob
  createdAt: Date
}

/**
 * The original spreadsheet a trader imported, kept for traceability.
 * `rowsImported` records how many stock items it produced, so a later review
 * can tell whether the file actually became the stock on the batch.
 */
export interface PackingListFile {
  id: number
  batchId: number
  filename: string
  mimeType: string
  size: number
  rowsImported: number
  data: Blob
  createdAt: Date
}

/** Files above this size are not stored; the import still completes. */
export const PACKING_LIST_FILE_SIZE_LIMIT = 2 * 1024 * 1024

export type PackingListColumn =
  | 'name'
  | 'category'
  | 'quantity'
  | 'buyingPrice'
  | 'sellingPrice'
  | 'marketPrice'
  | 'code'
  | 'section'
  | 'amount'

export type PackingListColumnMapping = Partial<
  Record<PackingListColumn, string>
>

export type DeliveryQuantityUnit = 'bale' | 'piece' | 'bundle'
export type IncomingDeliveryStatus = 'pending' | 'received'

export interface IncomingDelivery {
  id: number
  supplier: string
  supplierKey: string
  reference: string
  date: Date
  quantityUnit: DeliveryQuantityUnit
  totalCost?: number
  extraCosts: number
  containerNumber?: string
  sealNumber?: string
  fileName: string
  originalFile: Blob
  fingerprint: string
  duplicateImport: boolean
  status: IncomingDeliveryStatus
  isDeleted: boolean
}

export interface IncomingDeliveryItem {
  id: number
  deliveryId: number
  code?: string
  section: string
  name: string
  hasDescription?: boolean
  category: string
  listedQuantity: number
  buyingPrice: number
  sellingPrice?: number
  listedAmount?: number
  receivedQuantity?: number
  piecesPerUnit?: number
  matchedItemId?: number
}

export interface SupplierImportPreferences {
  supplierKey: string
  supplier: string
  mapping: PackingListColumnMapping
  itemNames: Record<string, string>
}

export type NewBatch = Omit<Batch, 'id' | 'isDeleted'> & {
  items?: BatchItemInput[]
}

export type BatchChanges = Partial<Omit<Batch, 'id' | 'isDeleted'>>

export type PaymentMethod = 'cash' | 'mpesa' | 'credit'

export interface Sale {
  id: number
  date: Date
  batchId: number
  itemId: number
  quantity: number
  listPrice: number
  buyingPriceAtSale: number
  categoryAtSale: string
  unitPrice: number
  total: number
  paymentMethod: PaymentMethod
  customerName?: string
  note: string
  isDeleted: boolean
}

export interface DebtPayment {
  id: number
  saleId: number
  date: Date
  amount: number
  note: string
  isDeleted: boolean
}

export type NewSale = Omit<
  Sale,
  | 'id'
  | 'isDeleted'
  | 'total'
  | 'listPrice'
  | 'buyingPriceAtSale'
  | 'categoryAtSale'
>
export type NewDebtPayment = Omit<DebtPayment, 'id' | 'isDeleted'>
export type DebtPaymentChanges = Partial<
  Omit<DebtPayment, 'id' | 'saleId' | 'isDeleted'>
>
export type SaleChanges = Partial<
  Omit<
    Sale,
    | 'id'
    | 'isDeleted'
    | 'total'
    | 'listPrice'
    | 'buyingPriceAtSale'
    | 'categoryAtSale'
  >
>

export type RestockOrderStatus = 'ordered' | 'received'

export interface RestockOrder {
  id: number
  itemId: number
  suggestedQuantity: number
  status: RestockOrderStatus
  orderedAt: Date
  receivedAt?: Date
}

export type ExpenseCategory = 'transport' | 'rent' | 'wages' | 'stall' | 'other'

export interface Expense {
  id: number
  date: Date
  category: ExpenseCategory
  amount: number
  note: string
  isDeleted: boolean
}

export interface OwnerWithdrawal {
  id: number
  date: Date
  amount: number
  note: string
  isDeleted: boolean
}

export interface Settings {
  language: 'en' | 'sw'
  largerText?: boolean
  weeklyPayYourself?: number
  /** Store a hash, never a plaintext PIN. */
  pin?: string
}

export type NewExpense = Omit<Expense, 'id' | 'isDeleted'>
export type ExpenseChanges = Partial<Omit<Expense, 'id' | 'isDeleted'>>
export type NewOwnerWithdrawal = Omit<OwnerWithdrawal, 'id' | 'isDeleted'>
export type OwnerWithdrawalChanges = Partial<
  Omit<OwnerWithdrawal, 'id' | 'isDeleted'>
>
