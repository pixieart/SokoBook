import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SokoBookDatabase } from './database'
import { createRepositories, type Repositories } from './repositories'

function makeFile(name: string, contents: string, type = 'text/csv') {
  return new File([contents], name, { type })
}

describe('packing list source files', () => {
  let database: SokoBookDatabase
  let repo: Repositories
  let batchId: number

  beforeEach(async () => {
    database = new SokoBookDatabase(`soko-book-files-${crypto.randomUUID()}`)
    repo = createRepositories(database)
    await database.open()
    batchId = await repo.createBatch({
      name: 'Jeans bale',
      buyDate: new Date('2026-10-01'),
      costTotal: 12000,
      notes: '',
      items: [],
    })
  })

  afterEach(async () => {
    await database.delete()
  })

  it('stores the original file against its batch', async () => {
    const file = makeFile('supplier-march.csv', 'Item,Qty\nJeans,12')

    const id = await repo.attachPackingListFile(batchId, file, 24)

    expect(id).toBeTypeOf('number')
    const [stored] = await repo.listPackingListFiles(batchId)
    expect(stored).toMatchObject({
      batchId,
      filename: 'supplier-march.csv',
      mimeType: 'text/csv',
      rowsImported: 24,
    })
    expect(stored.size).toBe(file.size)
  })

  it('keeps the file bytes so it can be opened later', async () => {
    const contents = 'Item,Qty,BP,SP\nMen jeans,12,18000,24000'
    await repo.attachPackingListFile(batchId, makeFile('bale.csv', contents), 1)

    const [stored] = await repo.listPackingListFiles(batchId)
    await expect(stored.data.text()).resolves.toBe(contents)
  })

  it('skips files over the size limit without throwing', async () => {
    const big = makeFile('huge.csv', 'x')
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 })

    const id = await repo.attachPackingListFile(batchId, big, 1)

    expect(id).toBeNull()
    expect(await repo.listPackingListFiles(batchId)).toHaveLength(0)
  })

  it('deletes a stored file', async () => {
    const id = await repo.attachPackingListFile(
      batchId,
      makeFile('a.csv', 'x'),
      1,
    )
    await repo.deletePackingListFile(id as number)
    expect(await repo.listPackingListFiles(batchId)).toHaveLength(0)
  })

  it('refuses to attach a file to a deleted batch', async () => {
    await repo.softDeleteBatch(batchId)
    await expect(
      repo.attachPackingListFile(batchId, makeFile('a.csv', 'x'), 1),
    ).rejects.toThrow()
  })
})
