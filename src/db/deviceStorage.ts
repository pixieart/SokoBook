/**
 * Asks the browser to keep this origin's data instead of treating it as
 * disposable. IndexedDB is evicted under storage pressure, and Safari clears
 * it after about seven days without a visit — unacceptable for a ledger.
 *
 * Chrome grants this silently for installed or frequently used sites. Firefox
 * shows a prompt. Safari returns false. The app must keep working either way,
 * so every failure is swallowed and reported as `false`.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false
  }
  try {
    if (await navigator.storage.persisted()) {
      return true
    }
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export async function isStoragePersisted(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return false
  }
  try {
    return await navigator.storage.persisted()
  } catch {
    return false
  }
}

export interface StorageEstimate {
  usedBytes: number
  quotaBytes: number
  persisted: boolean
}

export async function estimateStorage(): Promise<StorageEstimate> {
  const empty = { usedBytes: 0, quotaBytes: 0, persisted: false }
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return empty
  }
  try {
    const estimate = await navigator.storage.estimate()
    return {
      usedBytes: estimate.usage ?? 0,
      quotaBytes: estimate.quota ?? 0,
      persisted: await isStoragePersisted(),
    }
  } catch {
    return empty
  }
}
