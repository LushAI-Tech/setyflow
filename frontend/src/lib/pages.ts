/**
 * The page numbers to offer: the first, the last and those around the current
 * one, with `null` where some are left out. `1 … 4 5 6 … 11`
 */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const shown = [1, page - 1, page, page + 1, pages].filter((n, i, all) => n >= 1 && n <= pages && all.indexOf(n) === i)
  return shown.flatMap((n, i) => {
    const gap = i ? n - shown[i - 1] : 1
    // A gap of one page takes as much room as its number.
    return gap === 2 ? [n - 1, n] : gap > 2 ? [null, n] : [n]
  })
}
