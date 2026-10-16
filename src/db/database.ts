import Dexie, { type EntityTable } from 'dexie'
import type { Batch, Expense, OwnerWithdrawal, Sale, Settings } from './types'

interface StoredSettings extends Settings {
  id: 1
  isDeleted: boolean
}

export class SokoBookDatabase extends Dexie {
  batches!: EntityTable<Batch, 'id'>
  sales!: EntityTable<Sale, 'id'>
  expenses!: EntityTable<Expense, 'id'>
  ownerWithdrawals!: EntityTable<OwnerWithdrawal, 'id'>
  settings!: EntityTable<StoredSettings, 'id'>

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
  }
}

export const db = new SokoBookDatabase()
