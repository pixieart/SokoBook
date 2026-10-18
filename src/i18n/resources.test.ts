import { describe, expect, it } from 'vitest'
import { resources } from './resources'

function translationPaths(
  value: Record<string, unknown>,
  prefix = '',
): string[] {
  return Object.entries(value).flatMap(([key, entry]) => {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof entry === 'string') return [path]
    if (typeof entry === 'object' && entry !== null) {
      return translationPaths(entry as Record<string, unknown>, path)
    }
    return []
  })
}

describe('translation resources', () => {
  it('provides the same non-empty translation keys in English and Swahili', () => {
    const englishPaths = translationPaths(resources.en)
    const swahiliPaths = translationPaths(resources.sw)

    expect(swahiliPaths.sort()).toEqual(englishPaths.sort())
    expect(
      englishPaths.every((path) => {
        const value = path
          .split('.')
          .reduce<unknown>(
            (current, key) =>
              typeof current === 'object' && current !== null
                ? (current as Record<string, unknown>)[key]
                : undefined,
            resources.en,
          )
        return typeof value === 'string' && value.trim().length > 0
      }),
    ).toBe(true)
  })
})
