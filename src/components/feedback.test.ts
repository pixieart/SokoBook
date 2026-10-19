import { describe, expect, it } from 'vitest'
import { createFeedbackUrl } from './feedback'

describe('WhatsApp feedback link', () => {
  it('uses the configured phone number and URL-encodes the message', () => {
    expect(createFeedbackUrl('+254 712-345-678', 'Hello Soko Book!')).toBe(
      'https://wa.me/254712345678?text=Hello%20Soko%20Book!',
    )
  })

  it('opens the WhatsApp contact picker when no number is configured', () => {
    expect(createFeedbackUrl(undefined, 'Ningependa kutoa maoni')).toBe(
      'https://wa.me/?text=Ningependa%20kutoa%20maoni',
    )
  })
})
