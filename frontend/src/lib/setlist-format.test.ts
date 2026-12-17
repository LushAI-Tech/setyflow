import { describe, expect, it } from 'vitest'
import { bandInvitePath, datePassed, publicSetlistPath, setlistSlug } from './setlist-format'

describe('public link paths', () => {
  it('turns a name into plain words', () => {
    expect(setlistSlug('Friday Night Show')).toBe('friday-night-show')
    expect(setlistSlug('  Zoṭawng & Lâwm: Pa’s "Best" (2026)! ')).toBe('zotawng-lawm-pas-best-2026')
    expect(setlistSlug('a/b?c#d%20..')).toBe('a-b-c-d-20')
  })

  it('keeps long names short, without a trailing dash', () => {
    const slug = setlistSlug('word '.repeat(40))
    expect(slug.length).toBeLessThanOrEqual(60)
    expect(slug).toMatch(/word$/)
  })

  it('puts the name before the token, or leaves it out when nothing is left of it', () => {
    expect(publicSetlistPath('tok_en-1', 'Live')).toBe('/s/live/tok_en-1')
    expect(publicSetlistPath('tok_en-1', '🎸')).toBe('/s/tok_en-1')
    expect(bandInvitePath('tok_en-1', 'The Band')).toBe('/join/the-band/tok_en-1')
    expect(bandInvitePath('tok_en-1', '🎸')).toBe('/join/tok_en-1')
  })
})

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
