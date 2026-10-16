export type BatchUnit = 'bale' | 'piece' | 'bundle'

export interface Batch {
  id: number
  name: string
  category: string
  supplier?: string
  buyDate: Date
  costTotal: number
  quantity: number
  unit: BatchUnit
  quantityRemaining: number
  sellingPricePerUnit?: number
  notes: string
  isDeleted: boolean
}

export type PaymentMethod = 'cash' | 'mpesa' | 'credit'

export interface Sale {
  id: number
  date: Date
  batchId: number
  quantity: number
  unitPrice: number
  total: number
  paymentMethod: PaymentMethod
  customerName?: string
  note: string
  isDeleted: boolean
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
  weeklyPayYourself?: number
  /** Store a hash, never a plaintext PIN. */
  pin?: string
}

export type NewBatch = Omit<Batch, 'id' | 'isDeleted' | 'quantityRemaining'> & {
  quantityRemaining?: number
}

export type BatchChanges = Partial<
  Omit<Batch, 'id' | 'isDeleted' | 'quantityRemaining'>
>

export type NewSale = Omit<Sale, 'id' | 'isDeleted' | 'total'>
export type SaleChanges = Partial<Omit<Sale, 'id' | 'isDeleted' | 'total'>>
export type NewExpense = Omit<Expense, 'id' | 'isDeleted'>
export type ExpenseChanges = Partial<Omit<Expense, 'id' | 'isDeleted'>>
export type NewOwnerWithdrawal = Omit<OwnerWithdrawal, 'id' | 'isDeleted'>
export type OwnerWithdrawalChanges = Partial<
  Omit<OwnerWithdrawal, 'id' | 'isDeleted'>
>
