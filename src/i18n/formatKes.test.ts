import { describe, expect, it } from 'vitest'
import { formatKes } from './formatKes'

describe('formatKes', () => {
  it('formats Kenyan shillings with thousands separators', () => {
    expect(formatKes(48500)).toContain('48,500')
    expect(formatKes(48500)).toMatch(/^KES/)
  })

  it('formats zero without decimal places', () => {
    expect(formatKes(0)).toContain('0')
    expect(formatKes(0)).not.toContain('.')
  })
})
