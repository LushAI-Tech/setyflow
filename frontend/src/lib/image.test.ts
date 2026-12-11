import { describe, expect, it } from 'vitest'
import { centerCrop, formatBytes } from './image'

describe('centerCrop', () => {
  it('trims the sides of a wide image', () => {
    // 3000×1000 to 16:9 keeps the height: 1778 wide, centred.
    expect(centerCrop(3000, 1000, 16 / 9)).toEqual({ x: 611, y: 0, width: 1778, height: 1000 })
  })

  it('trims top and bottom of a tall (portrait) image', () => {
    expect(centerCrop(1080, 1920, 16 / 9)).toEqual({ x: 0, y: 656, width: 1080, height: 608 })
  })

  it('keeps an image that is already 16:9', () => {
    expect(centerCrop(1920, 1080, 16 / 9)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
  })
})

describe('formatBytes', () => {
  it('shows KB and MB', () => {
    expect(formatBytes(312 * 1024)).toBe('312 KB')
    expect(formatBytes(1.4 * 1024 * 1024)).toBe('1.4 MB')
    expect(formatBytes(10)).toBe('1 KB')
  })
})
