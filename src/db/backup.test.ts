import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createBackup,
  createCsvExport,
  parseBackup,
  restoreBackup,
} from './backup'
import { SokoBookDatabase } from './database'
import { createRepositories } from './repositories'

function parseCsvLine(line: string): string[] {
  const fields: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]
    if (character === '"' && quoted && line[index + 1] === '"') {
      field += '"'
      index += 1
    } else if (character === '"') {
      quoted = !quoted
    } else if (character === ',' && !quoted) {
      fields.push(field)
      field = ''
    } else {
      field += character
    }
  }
  fields.push(field)
  return fields
}

describe('local data backup and restore', () => {
  let source: SokoBookDatabase
  let destination: SokoBookDatabase
  let sourceName: string
  let destinationName: string

  beforeEach(async () => {
    sourceName = `soko-book-backup-source-${crypto.randomUUID()}`
    destinationName = `soko-book-backup-destination-${crypto.randomUUID()}`
    source = new SokoBookDatabase(sourceName)
    destination = new SokoBookDatabase(destinationName)
    await Promise.all([source.open(), destination.open()])
  })

  afterEach(async () => {
    source.close()
    destination.close()
    await Promise.all([source.delete(), destination.delete()])
  })

  it('round trips records, dates, binary files, settings, and links', async () => {
    const repositories = createRepositories(source)
    const batchId = await repositories.createBatch({
      name: 'Jeans bale',
      buyDate: new Date('2026-10-01T08:00:00'),
      costTotal: 1000,
      notes: 'Local note',
      items: [
        {
          name: 'Blue jeans',
          category: 'Jeans',
          quantity: 2,
          buyingPrice: 500,
          sellingPrice: 900,
        },
      ],
    })
    const item = (await repositories.listBatchItems(batchId))[0]
    const saleId = await repositories.createSale({
      date: new Date('2026-10-18T10:00:00'),
      batchId,
      itemId: item.id,
      quantity: 1,
      unitPrice: 900,
      paymentMethod: 'credit',
      customerName: 'Amina',
      note: '',
    })
    await repositories.createDebtPayment({
      saleId,
      date: new Date('2026-10-18T12:00:00'),
      amount: 200,
      note: 'Part paid',
    })
    await repositories.createExpense({
      date: new Date('2026-10-18T09:00:00'),
      category: 'transport',
      amount: 100,
      note: '',
    })
    await repositories.createOwnerWithdrawal({
      date: new Date('2026-10-18T11:00:00'),
      amount: 75,
      note: '',
    })
    await repositories.createSettings({
      language: 'sw',
      largerText: true,
      pin: 'pbkdf2-sha256$210000$YWJj$ZGVm',
    })
    await repositories.attachPackingListPhoto(
      batchId,
      'paper-list.png',
      new Blob(['packing-photo'], { type: 'image/png' }),
    )
    await repositories.attachPackingListFile(
      batchId,
      new File(['packing-file'], 'packing-list.csv', { type: 'text/csv' }),
      1,
    )
    await repositories.savePackingListMapping({ name: 'Description' })
    await repositories.saveSupplierImportPreferences({
      supplierKey: 'supplier',
      supplier: 'Supplier',
      mapping: { name: 'Name' },
      itemNames: {},
    })
    await source.table('stock').add({ name: 'legacy stock record' })
    await source.table('money').add({ name: 'legacy money record' })

    const backup = await createBackup(source)
    const parsed = await parseBackup(JSON.stringify(backup))
    expect(parsed.counts.sales).toBe(1)
    expect(parsed.counts.debtPayments).toBe(1)
    expect(parsed.counts.packingListPhotos).toBe(1)
    expect(parsed.counts.packingListFiles).toBe(1)
    await createRepositories(destination).createBatch({
      name: 'Should be replaced',
      buyDate: new Date(),
      notes: '',
    })

    await restoreBackup(destination, parsed)

    expect(await destination.batches.count()).toBe(1)
    expect(await destination.batches.get(batchId)).toMatchObject({
      name: 'Jeans bale',
      buyDate: new Date('2026-10-01T08:00:00'),
    })
    expect(await destination.sales.get(saleId)).toMatchObject({
      customerName: 'Amina',
      paymentMethod: 'credit',
    })
    expect(await destination.debtPayments.toArray()).toMatchObject([
      { saleId, amount: 200 },
    ])
    expect(
      await (await destination.packingListPhotos.toArray())[0].image.text(),
    ).toBe('packing-photo')
    const restoredFile = (await destination.packingListFiles.toArray())[0].data
    expect(restoredFile).toBeInstanceOf(File)
    await expect(restoredFile.text()).resolves.toBe('packing-file')
    expect(await destination.settings.get(1)).toMatchObject({
      language: 'sw',
      largerText: true,
      pin: 'pbkdf2-sha256$210000$YWJj$ZGVm',
    })
    expect(await destination.table('stock').toArray()).toMatchObject([
      { name: 'legacy stock record' },
    ])
    expect(parsed.createdAt).toBeInstanceOf(Date)
  })

  it('exports every table in one escaped CSV file', async () => {
    await createRepositories(source).createBatch({
      name: 'Bale, "winter"',
      buyDate: new Date('2026-10-01T08:00:00'),
      notes: '',
    })

    const csv = await createCsvExport(source)

    expect(csv.startsWith('\uFEFF"Table","Record ID","Record data"')).toBe(true)
    const batchLine = csv
      .split('\r\n')
      .find((line) => line.startsWith('"batches","1",'))
    expect(batchLine).toBeDefined()
    const fields = parseCsvLine(batchLine ?? '')
    expect(JSON.parse(fields[2])).toMatchObject({ name: 'Bale, "winter"' })
    expect(csv).toContain('"debtPayments"')
    expect(csv).toContain('"incomingDeliveries"')
  })

  it('rejects backups with missing tables or incomplete records', async () => {
    const backup = await createBackup(source)
    const missingTable = { ...backup, tables: { ...backup.tables } }
    delete missingTable.tables.money
    await expect(parseBackup(JSON.stringify(missingTable))).rejects.toThrow(
      'missing data types',
    )

    const incomplete = {
      ...backup,
      tables: {
        ...backup.tables,
        batches: [{ id: 1, name: 'Missing required batch fields' }],
      },
    }
    await expect(parseBackup(JSON.stringify(incomplete))).rejects.toThrow(
      'missing buyDate',
    )
  })

  it('still opens version-one backups made before checksum protection', async () => {
    const current = await createBackup(source)
    const previousVersion = {
      format: current.format,
      version: 1,
      createdAt: current.createdAt,
      tables: current.tables,
    }

    const parsed = await parseBackup(JSON.stringify(previousVersion))

    expect(parsed.createdAt).toBeInstanceOf(Date)
    expect(parsed.counts.batches).toBe(0)
    expect(parsed.counts.packingListFiles).toBe(0)
  })
})
