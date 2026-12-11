import { describe, expect, it } from 'vitest'
import { initials, nameHue } from './initials'

describe('initials', () => {
  it('takes the first and last words', () => {
    expect(initials('John Newton')).toBe('JN')
    expect(initials('Johann Sebastian Bach')).toBe('JB')
    expect(initials('  ira   gershwin ')).toBe('IG')
  })

  it('takes two letters of a single word', () => {
    expect(initials('Traditional')).toBe('TR')
    expect(initials('X')).toBe('X')
  })

  it('ignores punctuation and digits', () => {
    expect(initials('J. S. Bach')).toBe('JB')
    expect(initials("Sinéad O'Connor")).toBe('SO')
    expect(initials('Blink-182')).toBe('BL')
  })

  it('handles letters beyond ASCII', () => {
    expect(initials('Ölafur Arnalds')).toBe('ÖA')
    expect(initials('Łucja')).toBe('ŁU')
  })

  it('falls back when there are no letters', () => {
    expect(initials('')).toBe('?')
    expect(initials('123')).toBe('?')
  })
})

describe('nameHue', () => {
  it('is stable and case-insensitive', () => {
    expect(nameHue('John Newton')).toBe(nameHue('john newton'))
    expect(nameHue('John Newton')).toBeGreaterThanOrEqual(0)
    expect(nameHue('John Newton')).toBeLessThan(360)
  })
})
