import { describe, expect, it } from 'vitest'
import {
  checkRecoveryWords,
  createRecoveryWords,
  RECOVERY_WORDS,
  RECOVERY_WORD_COUNT,
  recoveryPhrase,
} from './recoveryKey'

function fakeRandom(values: number[]) {
  let index = 0
  return {
    getRandomValues<T extends ArrayBufferView | null>(array: T): T {
      const view = array as Uint32Array
      for (let position = 0; position < view.length; position += 1) {
        view[position] = values[index % values.length] + position
        index += 1
      }
      return array
    },
  } as Crypto
}

describe('recovery key', () => {
  it('generates twenty-four words that pass their own check', () => {
    const words = createRecoveryWords()
    expect(words).toHaveLength(RECOVERY_WORD_COUNT)
    for (const word of words) expect(RECOVERY_WORDS).toContain(word)
    expect(checkRecoveryWords(recoveryPhrase(words))).toEqual({
      ok: true,
      words,
    })
  })

  it('generates a different key every time', () => {
    const first = recoveryPhrase(createRecoveryWords())
    const second = recoveryPhrase(createRecoveryWords())
    expect(first).not.toBe(second)
  })

  it('rejects a phrase of the wrong length', () => {
    const words = createRecoveryWords()
    const result = checkRecoveryWords(words.slice(0, 11).join(' '))
    expect(result).toEqual({ ok: false, reason: 'length' })
  })

  it('names a word that is not in the list', () => {
    const words = createRecoveryWords()
    words[1] = 'zzzz'
    expect(checkRecoveryWords(words.join(' '))).toEqual({
      ok: false,
      reason: 'unknownWord',
      detail: 'zzzz',
    })
  })

  it('catches a plausible misread word in each position', () => {
    const words = createRecoveryWords()
    for (const position of Array.from(
      { length: RECOVERY_WORD_COUNT },
      (_, index) => index,
    )) {
      const altered = [...words]
      const replacement = RECOVERY_WORDS.find(
        (word) => word !== words[position],
      )!
      altered[position] = replacement
      const result = checkRecoveryWords(altered.join(' '))
      // Data words break the checksum, check words disagree with their group.
      expect(result.ok).toBe(false)
    }
  })

  it('accepts messy typing and pasted formatting', () => {
    const words = createRecoveryWords()
    const typed = `  ${words.join('   ').toUpperCase()}\n`
    expect(checkRecoveryWords(typed).ok).toBe(true)
  })

  it('is stable for a fixed random source', () => {
    const random = fakeRandom([3, 7, 11, 19])
    expect(createRecoveryWords(random)).toEqual(createRecoveryWords(random))
  })
})
