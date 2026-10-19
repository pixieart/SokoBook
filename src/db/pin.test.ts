import { describe, expect, it } from 'vitest'
import { hashPin, validatePin, verifyPin } from './pin'

describe('local PIN protection', () => {
  it('hashes PINs with unique salts and verifies them', async () => {
    const first = await hashPin('4826')
    const second = await hashPin('4826')

    expect(first).not.toBe('4826')
    expect(first).not.toBe(second)
    await expect(verifyPin('4826', first)).resolves.toBe(true)
    await expect(verifyPin('1111', first)).resolves.toBe(false)
  })

  it('accepts only four to six digits', () => {
    expect(() => validatePin('123')).toThrow('4 to 6')
    expect(() => validatePin('1234567')).toThrow('4 to 6')
    expect(() => validatePin('12a4')).toThrow('4 to 6')
  })
})
