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
  name: string
  category: string
  quantity: number
  quantityRemaining: number
  buyingPrice: number
  sellingPrice: number
  marketPrice?: number
  restockLevel?: number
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

export type PackingListColumn =
  | 'name'
  | 'category'
  | 'quantity'
  | 'buyingPrice'
  | 'sellingPrice'
  | 'marketPrice'

export type PackingListColumnMapping = Partial<
  Record<PackingListColumn, string>
>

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
  unitPrice: number
  total: number
  paymentMethod: PaymentMethod
  customerName?: string
  note: string
  isDeleted: boolean
}

export type NewSale = Omit<Sale, 'id' | 'isDeleted' | 'total'>
export type SaleChanges = Partial<Omit<Sale, 'id' | 'isDeleted' | 'total'>>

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
