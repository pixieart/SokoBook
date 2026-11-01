import Dexie, { type Table } from 'dexie'

/*
 * Encryption for records at rest.
 *
 * IndexedDB gives anyone with the phone (or a copy of its browser storage)
 * every sale, price and debt in plain text. This wraps each write so the value
 * that lands in the database is AES-GCM ciphertext instead.
 *
 * Key model, and its edge:
 *   - The recovery key is the ONLY secret. It derives the encryption key.
 *   - The PIN never derives anything; it only guards this screen.
 *   - So the 25 words open the data on any phone, and losing them means the
 *     records cannot be read. That is what encryption means; it is stated in
 *     the UI rather than hidden.
 *
 * Why the wrapped key exists:
 *   The phrase is hashed to a *key-encryption key*. A random *data-encryption
 *   key* is wrapped with it and stored. The database is decrypted with the
 *   data key. This means an account can only ever be opened by one phrase --
 *   a second phrase cannot accidentally read it -- and it leaves room to add
 *   a passphrase change later without re-encrypting every record.
 */

const iterations = 310_000
const keyLength = 256
const ivBytes = 12

export const ENCRYPTED_PREFIX = 'sbenc1:'

function requireCrypto(): Crypto {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.getRandomValues) {
    throw new Error('This browser cannot encrypt your records.')
  }
  return globalThis.crypto
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

async function deriveWrappingKey(
  phrase: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const cryptoApi = requireCrypto()
  const material = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(phrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return cryptoApi.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-KW', length: keyLength },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

export interface WrappedDataKey {
  /** Base64 salt fed to PBKDF2 with the recovery phrase. */
  salt: string
  /** Base64 AES-KW wrapped data key. */
  wrapped: string
  /** PBKDF2 rounds, so old accounts keep opening if this default is raised. */
  iterations: number
}

type EncodedVaultValue =
  | null
  | string
  | number
  | boolean
  | EncodedVaultValue[]
  | { [key: string]: EncodedVaultValue }

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function encodeVaultValue(value: unknown): Promise<EncodedVaultValue> {
  if (value instanceof Date) {
    return { $sokoBookType: 'date', value: value.toISOString() }
  }
  if (value instanceof Blob) {
    const bytes = new Uint8Array(await value.arrayBuffer())
    let binary = ''
    for (let index = 0; index < bytes.length; index += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
    }
    return {
      $sokoBookType:
        typeof File !== 'undefined' && value instanceof File ? 'file' : 'blob',
      type: value.type,
      ...(typeof File !== 'undefined' && value instanceof File
        ? { name: value.name, lastModified: value.lastModified }
        : {}),
      value: btoa(binary),
    }
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map(encodeVaultValue))
  }
  if (isObject(value)) {
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error('This record contains data that cannot be encrypted.')
    }
    const entries = await Promise.all(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(
          async ([key, entry]) => [key, await encodeVaultValue(entry)] as const,
        ),
    )
    return Object.fromEntries(entries)
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value
  }
  throw new Error('This record contains data that cannot be encrypted.')
}

function decodeVaultValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeVaultValue)
  if (!isObject(value)) return value
  if (value.$sokoBookType === 'date') {
    if (typeof value.value !== 'string') {
      throw new Error('An encrypted record contains an invalid date.')
    }
    const date = new Date(value.value)
    if (!Number.isFinite(date.getTime())) {
      throw new Error('An encrypted record contains an invalid date.')
    }
    return date
  }
  if (value.$sokoBookType === 'blob' || value.$sokoBookType === 'file') {
    if (typeof value.value !== 'string' || typeof value.type !== 'string') {
      throw new Error('An encrypted record contains an invalid attachment.')
    }
    let bytes: Uint8Array<ArrayBuffer>
    try {
      bytes = Uint8Array.from(atob(value.value), (character) =>
        character.charCodeAt(0),
      )
    } catch (cause) {
      throw new Error('An encrypted record contains an invalid attachment.', {
        cause,
      })
    }
    if (
      value.$sokoBookType === 'file' &&
      typeof value.name === 'string' &&
      typeof value.lastModified === 'number' &&
      typeof File !== 'undefined'
    ) {
      return new File([bytes], value.name, {
        type: value.type,
        lastModified: value.lastModified,
      })
    }
    return new Blob([bytes], { type: value.type })
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, decodeVaultValue(entry)]),
  )
}

/**
 * Settings live inside the encrypted database, so the salt that opens them
 * must sit outside it. This is not secret: it is a salt, and the wrapped key
 * next to it is useless without the phrase.
 */
export function vaultStoreName(): string {
  return 'soko-book-vault'
}

interface VaultRecord {
  id: 1
  wrapped: WrappedDataKey
}

function openVault(): Dexie {
  const vault = new Dexie(vaultStoreName())
  vault.version(1).stores({ keys: 'id' })
  return vault
}

export async function saveVaultKey(wrapped: WrappedDataKey): Promise<void> {
  const vault = openVault()
  try {
    await vault.table<VaultRecord>('keys').put({ id: 1, wrapped })
  } finally {
    vault.close()
  }
}

export async function loadVaultKey(): Promise<WrappedDataKey | undefined> {
  const vault = openVault()
  try {
    const record = await vault.table<VaultRecord>('keys').get(1)
    return record?.wrapped
  } finally {
    vault.close()
  }
}

export async function clearVaultKey(): Promise<void> {
  const vault = openVault()
  try {
    await vault.table('keys').clear()
  } finally {
    vault.close()
  }
}

/**
 * Generate a fresh data key and wrap it with the recovery phrase. Called once,
 * when the trader creates their account.
 */
export async function createWrappedDataKey(
  phrase: string,
): Promise<{ wrapped: WrappedDataKey; dataKey: CryptoKey }> {
  const cryptoApi = requireCrypto()
  const salt = new Uint8Array(new ArrayBuffer(16))
  cryptoApi.getRandomValues(salt)
  const wrappingKey = await deriveWrappingKey(phrase, salt)
  const dataKey = await cryptoApi.subtle.generateKey(
    { name: 'AES-GCM', length: keyLength },
    true,
    ['encrypt', 'decrypt'],
  )
  const wrapped = await cryptoApi.subtle.wrapKey('raw', dataKey, wrappingKey, {
    name: 'AES-KW',
  })
  return {
    wrapped: {
      salt: toBase64(salt),
      wrapped: toBase64(new Uint8Array(wrapped)),
      iterations,
    },
    dataKey,
  }
}

/**
 * Unwrap the stored data key with a phrase. Returns null when the phrase is
 * not the one this account was created with -- AES-KW fails its integrity
 * check rather than producing a wrong key.
 */
export async function unwrapDataKey(
  phrase: string,
  stored: WrappedDataKey,
): Promise<CryptoKey | null> {
  const cryptoApi = requireCrypto()
  try {
    const salt = fromBase64(stored.salt)
    const material = await cryptoApi.subtle.importKey(
      'raw',
      new TextEncoder().encode(phrase),
      'PBKDF2',
      false,
      ['deriveKey'],
    )
    const wrappingKey = await cryptoApi.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt,
        iterations: stored.iterations,
      },
      material,
      { name: 'AES-KW', length: keyLength },
      false,
      ['unwrapKey'],
    )
    return await cryptoApi.subtle.unwrapKey(
      'raw',
      fromBase64(stored.wrapped),
      wrappingKey,
      { name: 'AES-KW' },
      { name: 'AES-GCM', length: keyLength },
      true,
      ['encrypt', 'decrypt'],
    )
  } catch {
    return null
  }
}

/** Ciphertext carries its IV, so a record is self-contained. */
export function isEncryptedValue(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_PREFIX)
}

export async function encryptValue(
  value: unknown,
  dataKey: CryptoKey,
): Promise<string> {
  const cryptoApi = requireCrypto()
  const iv = new Uint8Array(new ArrayBuffer(ivBytes))
  cryptoApi.getRandomValues(iv)
  const plaintext = new TextEncoder().encode(
    JSON.stringify(await encodeVaultValue(value)),
  )
  const ciphertext = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv },
    dataKey,
    plaintext,
  )
  return `${ENCRYPTED_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(ciphertext))}`
}

export async function decryptValue<T>(
  value: string,
  dataKey: CryptoKey,
): Promise<T> {
  const cryptoApi = requireCrypto()
  const [ivPart, cipherPart] = value.slice(ENCRYPTED_PREFIX.length).split(':')
  if (!ivPart || !cipherPart) {
    throw new Error('Saved record is not readable.')
  }
  const plaintext = await cryptoApi.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(ivPart) },
    dataKey,
    fromBase64(cipherPart),
  )
  return decodeVaultValue(
    JSON.parse(new TextDecoder().decode(plaintext)) as unknown,
  ) as T
}

/* ------------------------------------------------------------------ */
/* Table middleware                                                     */
/* ------------------------------------------------------------------ */

/**
 * The plaintext behind each stored ciphertext, keyed by the CryptoKey in use.
 * Rows are stored as `{ id, cipher }`, so a read that hands back a fresh object
 * has no other way to find its plaintext. Entries live as long as the session.
 */
const cipherCache = new WeakMap<CryptoKey, Map<string, unknown>>()

function decryptCache(dataKey: CryptoKey): Map<string, unknown> {
  const existing = cipherCache.get(dataKey)
  if (existing) return existing
  const created = new Map<string, unknown>()
  cipherCache.set(dataKey, created)
  return created
}

/**
 * What every protected table exposes so records can be encrypted before the
 * write. See `withProtectedTable` in protectedDb.ts for the write path.
 */
export interface ProtectedTableHelpers {
  prepare: <T>(value: T) => Promise<T>
  prepareAll: <T>(values: T[]) => Promise<T[]>
  /**
   * Register a write that is already sealed. Inside a Dexie transaction the
   * stored object is a clone of the prepared one, so this is what makes the
   * clone readable again; it is a no-op outside a transaction.
   */
  accept: (value: unknown) => void
  acceptAll: (values: unknown[]) => void
  dataKey: CryptoKey
}

/**
 * The record as it exists on disk. `id` stays plaintext because primary keys
 * are not encryptable and because this app looks records up by id.
 */
export interface EncryptedDocument {
  id: unknown
  cipher: string
}

/**
 * Wrap a record in ciphertext and remember its plaintext for this session.
 * Shared by the pre-write helpers and by the synchronous `creating` hook.
 */
async function sealRecord(
  record: Record<string, unknown>,
  dataKey: CryptoKey,
  byCipher: Map<string, unknown>,
): Promise<void> {
  const plain = { ...record }
  // Kept separately: deleting `id` below would otherwise erase it here too.
  const id = plain.id
  const cipher = await encryptValue(plain, dataKey)
  for (const key of Object.keys(record)) {
    if (key !== 'id') delete record[key]
  }
  record.id = id
  record.cipher = cipher
  byCipher.set(cipher, plain)
  // Writes are cloned inside transactions, so the stored row is matched by
  // its ciphertext rather than by object identity.
  plaintexts.set(record, plain)
}

const plaintexts = new WeakMap<object, unknown>()

/** The session cache for a key, shared by every table sealed with it. */
export function sessionCache(dataKey: CryptoKey): Map<string, unknown> {
  return decryptCache(dataKey)
}

/**
 * Read one record: sealed rows are decrypted with the key, plaintext rows are
 * returned unchanged.
 *
 * This is the single read path. Backup and restore call it directly (they hold
 * the key and can wait for AES); the reading hook calls it with whatever the
 * session cache already holds. Keeping one function means a row means the same
 * thing whether it was read through Dexie or through `readTable`.
 */
export async function readRecord<T>(
  record: T,
  dataKey: CryptoKey,
  cache: Map<string, unknown> = decryptCache(dataKey),
): Promise<T> {
  if (!isSealedRecord(record)) return record
  const { id, cipher } = record
  const cached = cache.get(cipher)
  if (cached !== undefined) return { ...(cached as object), id } as T
  const plain = await decryptValue<Record<string, unknown>>(cipher, dataKey)
  cache.set(cipher, plain)
  return { ...plain, id } as T
}

/** A stored row: `id` beside the ciphertext of everything else. */
export function isSealedRecord(record: unknown): record is EncryptedDocument {
  return (
    typeof record === 'object' &&
    record !== null &&
    isEncryptedValue((record as { cipher?: unknown }).cipher)
  )
}

/**
 * Encrypt every stored document and decrypt every read one.
 *
 * The row that lands in IndexedDB is `{ id, cipher }`: `id` stays plaintext
 * because primary keys are not encryptable, and because this app looks records
 * up by id. Everything else is inside `cipher`, which also means no other
 * IndexedDB index (date, batchId, ...) can be queried any more -- callers read
 * whole tables or by id only.
 */
export function protectTable(table: Table, dataKey: CryptoKey): void {
  // This hook layer is being replaced by a repository-boundary design; it is
  // kept working until backup/restore and the read path have moved.
  //
  // Dexie hooks are synchronous: a Promise returned from one is not awaited,
  // and the pending Promise itself is what gets stored. So ciphertext is
  // prepared *before* the write, and the hooks only swap fields and look up the
  // result:
  //
  //   table.prepare(obj)   async, before writing -> obj becomes { id, cipher }
  //   creating / updating  sync                  -> re-seals if it was not
  //   reading              sync                  -> plaintext from the cache
  //
  // Reads must stay synchronous too: liveQuery hands results to React as they
  // arrive, so a Promise-returning reading hook would give it a Promise.
  //
  const plaintexts = new WeakMap<object, unknown>()
  const byCipher = decryptCache(dataKey)

  /**
   * Synchronous, as Dexie requires: only rows already decrypted in this
   * session can be returned. A sealed row the cache has never seen (one written
   * by a restore, say) is not decrypted here. It is reported once, loudly,
   * because silently handing back ciphertext hides a broken read behind a
   * confusing one later.
   */
  function plainOf(record: Record<string, unknown>): unknown {
    if (!isSealedRecord(record)) return record
    const cached = plaintexts.get(record) ?? byCipher.get(record.cipher)
    if (cached !== undefined) return { ...(cached as object), id: record.id }
    throw new Error(
      'A saved record has not been read since this device opened it. Read it with readTable() from backupSealing.ts, or reopen Soko Book with the account that created it.',
    )
  }

  async function prepare<T>(value: T): Promise<T> {
    // Mappings live in `sealRecord`, keyed by ciphertext as well as object,
    // because the row that is finally stored is usually a clone.
    await sealRecord(value as Record<string, unknown>, dataKey, byCipher)
    return value
  }

  /**
   * A prepared record, or one whose ciphertext is already known, is sealed and
   * needs nothing further. Anything else reached the table without going
   * through the helpers, which would store plaintext (or a Promise), so it is
   * refused rather than silently written.
   */
  function accept(value: unknown): void {
    const record = value as Record<string, unknown>
    if (isEncryptedValue(record.cipher)) return
    if (typeof record.cipher === 'string') {
      throw new Error(
        'A record reached the database unencrypted. Write through the repositories.',
      )
    }
    throw new Error(
      'A record was written without being encrypted. Write through the repositories.',
    )
  }

  function acceptAll(values: unknown[]): void {
    for (const value of values) accept(value)
  }

  table.hook('creating', (key, value) => {
    // `prepare` runs before an auto-incremented key is assigned, so a prepared
    // row has no `id` yet. `accept` is skipped for those: the caller has
    // already sealed it, and writing a placeholder here would be stored.
    if (!isEncryptedValue((value as Record<string, unknown>).cipher)) {
      accept(value)
    }
    void key
  })

  table.hook('updating', (changes) => {
    if (!isEncryptedValue((changes as Record<string, unknown>).cipher)) {
      throw new Error(
        'A record was updated without being encrypted. Write through the repositories.',
      )
    }
  })

  table.hook('reading', (value) => plainOf(value as Record<string, unknown>))

  Object.assign(table, {
    prepare,
    prepareAll: <T>(values: T[]) => Promise.all(values.map(prepare<T>)),
    accept,
    acceptAll,
    dataKey,
  } satisfies Partial<ProtectedTableHelpers>)
}
