import { describe, expect, it } from 'vitest'
import { findPeakDayIndex } from './peakDay'

const day = (total: number, iso = '2026-03-16') => ({
  date: new Date(`${iso}T12:00:00`),
  total,
})

describe('findPeakDayIndex', () => {
  it('returns the best-selling day', () => {
    expect(findPeakDayIndex([day(100), day(500), day(200)])).toBe(1)
  })

  it('returns -1 when nothing was sold', () => {
    expect(findPeakDayIndex([day(0), day(0)])).toBe(-1)
  })

  it('keeps the earliest day when totals tie', () => {
    expect(findPeakDayIndex([day(300), day(300), day(100)])).toBe(0)
  })

  it('ignores zero days when picking a peak', () => {
    expect(findPeakDayIndex([day(0), day(0), day(1)])).toBe(2)
  })

  it('handles an empty week', () => {
    expect(findPeakDayIndex([])).toBe(-1)
  })
})
