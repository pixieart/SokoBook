import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { repositories } from '../../db'
import type { Batch, BatchItem, Sale } from '../../db'

interface SalesData {
  batches: Batch[]
  items: BatchItem[]
  sales: Sale[]
}

export function useSalesData() {
  const [data, setData] = useState<SalesData>({
    batches: [],
    items: [],
    sales: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [batches, items, sales] = await Promise.all([
        repositories.listBatches(),
        repositories.listBatchItems(),
        repositories.listSales(),
      ])
      return { batches, items, sales }
    }).subscribe({
      next: (nextData) => {
        setData(nextData)
        setIsLoading(false)
        setLoadError(null)
      },
      error: (error: unknown) => {
        setIsLoading(false)
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Could not load stock and sales. Please try again.',
        )
      },
    })

    return () => subscription.unsubscribe()
  }, [])

  return { ...data, isLoading, loadError }
}
