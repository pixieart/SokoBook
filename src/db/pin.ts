const iterations = 210_000
const derivedBits = 256

function requireCrypto(): Crypto {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.getRandomValues) {
    throw new Error('Secure PIN protection is not available in this browser.')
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

async function derivePin(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const cryptoApi = requireCrypto()
  const key = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await cryptoApi.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    derivedBits,
  )
  return new Uint8Array(bits)
}

export function validatePin(pin: string): void {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('PIN must be 4 to 6 numbers.')
  }
}

export async function hashPin(pin: string): Promise<string> {
  validatePin(pin)
  const salt = new Uint8Array(new ArrayBuffer(16))
  requireCrypto().getRandomValues(salt)
  const hash = await derivePin(pin, salt)
  return `pbkdf2-sha256$${iterations}$${toBase64(salt)}$${toBase64(hash)}`
}

export async function verifyPin(
  pin: string,
  encoded: string,
): Promise<boolean> {
  if (!/^\d{4,6}$/.test(pin)) return false
  const [algorithm, rounds, encodedSalt, encodedHash, extra] =
    encoded.split('$')
  const count = Number(rounds)
  if (
    algorithm !== 'pbkdf2-sha256' ||
    !Number.isSafeInteger(count) ||
    count < 100_000 ||
    count > 1_000_000 ||
    !encodedSalt ||
    !encodedHash ||
    extra !== undefined
  ) {
    throw new Error(
      'Saved PIN data is invalid. Remove PIN protection in recovery settings.',
    )
  }
  const hash = await derivePin(pin, fromBase64(encodedSalt))
  const expected = fromBase64(encodedHash)
  if (hash.length !== expected.length) return false
  let difference = 0
  for (let index = 0; index < hash.length; index += 1) {
    difference |= hash[index] ^ expected[index]
  }
  return difference === 0
}
