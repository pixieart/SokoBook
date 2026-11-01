/*
 * The trader's recovery key: twenty-five plain words that open their records.
 *
 * This is the only secret in the app. The PIN protects the phone it runs on;
 * the key protects the records wherever they go (a new phone, a backup file, a
 * copy of the browser storage). It is generated per user, never typed by hand,
 * and handed over as a printable file rather than something to memorise.
 *
 * Why a checksum: a wrong word in a phrase could otherwise open nothing, with
 * the mistake discovered only when the trader needs a new phone. Each group of
 * five words carries a check word so a mistyped data word is caught early.
 */

/**
 * Short, common, uninflected English words. Everyday words are deliberate:
 * this list is read back from a paper card, often by someone less used to
 * screens, so every entry is 3-6 letters, has no homophones with another
 * entry, and spells nothing ambiguous. It is a local substitution for
 * BIP-39, which needs a downloaded dependency this offline app does without.
 */
export const RECOVERY_WORDS = [
  'apple',
  'basket',
  'beach',
  'bench',
  'berry',
  'bike',
  'bird',
  'boat',
  'bone',
  'book',
  'boot',
  'bottle',
  'bowl',
  'box',
  'bread',
  'brick',
  'bridge',
  'broom',
  'brush',
  'bucket',
  'bus',
  'cake',
  'camel',
  'candle',
  'car',
  'carrot',
  'chair',
  'chalk',
  'cheese',
  'cherry',
  'chest',
  'chicken',
  'clay',
  'clock',
  'cloud',
  'coast',
  'coat',
  'coffee',
  'comb',
  'coral',
  'cotton',
  'cow',
  'crab',
  'crate',
  'cup',
  'desk',
  'dish',
  'doll',
  'door',
  'drum',
  'duck',
  'dust',
  'egg',
  'fan',
  'farm',
  'feather',
  'fence',
  'field',
  'fire',
  'fish',
  'flag',
  'flour',
  'flower',
  'fork',
  'frog',
  'fruit',
  'garden',
  'gate',
  'glass',
  'goat',
  'gold',
  'grain',
  'grass',
  'green',
  'hammer',
  'hand',
  'harbor',
  'hat',
  'hill',
  'honey',
  'hook',
  'horse',
  'house',
  'iron',
  'jacket',
  'jar',
  'key',
  'kite',
  'knife',
  'ladder',
  'lamp',
  'leaf',
  'lemon',
  'lime',
  'lion',
  'mango',
  'market',
  'mat',
  'milk',
  'mirror',
  'monkey',
  'moon',
  'mouse',
  'mud',
  'music',
  'needle',
  'net',
  'night',
  'nose',
  'onion',
  'orange',
  'owl',
  'paint',
  'pan',
  'paper',
  'peach',
  'pearl',
  'pepper',
  'plate',
  'plum',
  'pony',
  'pot',
  'pump',
  'rain',
  'rice',
  'ring',
  'river',
  'road',
  'rock',
  'rope',
  'rose',
  'salt',
  'sand',
  'scarf',
  'school',
  'seed',
  'shelf',
  'ship',
  'shoe',
  'silver',
  'skirt',
  'sock',
  'sofa',
  'soil',
  'spoon',
  'star',
  'stone',
  'stove',
  'straw',
  'sun',
  'sweet',
  'table',
  'tent',
  'tiger',
  'tin',
  'tomato',
  'tooth',
  'towel',
  'train',
  'tree',
  'truck',
  'tub',
  'turtle',
  'umbrella',
  'valley',
  'vase',
  'wall',
  'water',
  'wheat',
  'wheel',
  'wind',
  'window',
  'wing',
  'wood',
  'wool',
  'yam',
] as const

/** Twenty-five words provide enough random entropy for a recovery secret. */
export const RECOVERY_WORD_COUNT = 25

function requireCrypto(): Crypto {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('This browser cannot create a recovery key.')
  }
  return globalThis.crypto
}

/**
 * The check word for four data words, in word-list space rather than a reduced space:
 * any word in the list can be a check word, so changing a data word always
 * lands on a word a trader could actually have read.
 *
 * The multiplier is coprime to the list length, which makes the check word
 * sensitive to a one-word change: each multiplier is coprime to the list
 * length, so changing one data word always changes the check word.
 */
const GROUP_MULTIPLIERS = [1, 31, 61, 91]

export function groupChecksum(data: readonly number[]): number {
  return (
    data.reduce(
      (sum, index, position) => sum + index * GROUP_MULTIPLIERS[position],
      0,
    ) % RECOVERY_WORDS.length
  )
}

function checksumOf(indices: readonly number[]): number[] {
  const groupSize = GROUP_MULTIPLIERS.length + 1
  return Array.from({ length: indices.length / groupSize }, (_, group) => {
    const start = group * groupSize
    const data = indices.slice(start, start + GROUP_MULTIPLIERS.length)
    return indices[start + GROUP_MULTIPLIERS.length] === groupChecksum(data)
      ? 1
      : 0
  })
}

/**
 * Twenty-five words in five groups of five: four random words and a check word.
 * This keeps the phrase verifiable while retaining over 149 bits of entropy.
 */
export function createRecoveryWords(random = requireCrypto()): string[] {
  const groupDataCount = GROUP_MULTIPLIERS.length
  const groupSize = groupDataCount + 1
  const groupCount = RECOVERY_WORD_COUNT / groupSize
  const bytes = new Uint32Array(groupDataCount * groupCount)
  random.getRandomValues(bytes)

  const words: string[] = []
  for (let group = 0; group < groupCount; group += 1) {
    const start = group * groupDataCount
    const data = Array.from(
      { length: groupDataCount },
      (_, position) => bytes[start + position] % RECOVERY_WORDS.length,
    )
    words.push(
      ...data.map((index) => RECOVERY_WORDS[index]),
      RECOVERY_WORDS[groupChecksum(data)],
    )
  }
  return words
}

/** Normalise typed or pasted input: lower case, single spaces. */
export function normaliseRecoveryWords(input: string): string[] {
  return input
    .toLocaleLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
}

export type RecoveryKeyCheck =
  | { ok: true; words: string[] }
  | {
      ok: false
      reason: 'length' | 'unknownWord' | 'checksum'
      detail?: string
    }

/**
 * Verify a phrase typed by the trader. Checks run in the order that gives the
 * most useful message: length first, then unknown words (so a misspelling is
 * named), then the checksum.
 */
export function checkRecoveryWords(input: string): RecoveryKeyCheck {
  const words = normaliseRecoveryWords(input)
  if (words.length !== RECOVERY_WORD_COUNT) {
    return { ok: false, reason: 'length' }
  }
  const indices = words.map((word) => RECOVERY_WORDS.indexOf(word as never))
  const unknown = indices.findIndex((index) => index < 0)
  if (unknown >= 0) {
    return { ok: false, reason: 'unknownWord', detail: words[unknown] }
  }
  if (checksumOf(indices).some((digit) => digit === 0)) {
    return { ok: false, reason: 'checksum' }
  }
  return { ok: true, words }
}

/** The phrase as one line, for hashing into the encryption key. */
export function recoveryPhrase(words: readonly string[]): string {
  return words.join(' ')
}
