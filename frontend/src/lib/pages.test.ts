import { describe, expect, it } from 'vitest'
import { pageNumbers } from './pages'

describe('pageNumbers', () => {
  it('shows every page when there are few', () => {
    expect(pageNumbers(1, 1)).toEqual([1])
    expect(pageNumbers(2, 4)).toEqual([1, 2, 3, 4])
  })

  it('leaves out the middle when there are many', () => {
    expect(pageNumbers(1, 11)).toEqual([1, 2, null, 11])
    expect(pageNumbers(6, 11)).toEqual([1, null, 5, 6, 7, null, 11])
    expect(pageNumbers(11, 11)).toEqual([1, null, 10, 11])
  })

  it('never hides just one page', () => {
    expect(pageNumbers(4, 11)).toEqual([1, 2, 3, 4, 5, null, 11])
  })
})
