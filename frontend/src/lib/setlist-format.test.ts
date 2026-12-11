import { describe, expect, it } from 'vitest'
import { datePassed } from './setlist-format'

describe('datePassed', () => {
  const today = '2026-12-11'

  it('is true for days before today', () => {
    expect(datePassed('2026-12-10', today)).toBe(true)
    expect(datePassed('2025-01-31', today)).toBe(true)
  })

  it('is false on the day itself, later, and without a date', () => {
    expect(datePassed(today, today)).toBe(false)
    expect(datePassed('2027-01-01', today)).toBe(false)
    expect(datePassed(null, today)).toBe(false)
    expect(datePassed('', today)).toBe(false)
  })
})
