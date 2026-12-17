import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

/**
 * Printing a page that has its own paper version. `ready` says to render that
 * version: it's only built once printing starts (from `print()` or the
 * browser's own Print), since it holds every chart. `name` becomes the
 * suggested PDF file name; `text` is what the chart font has to cover.
 */
export function usePrintSheet(name: string | undefined, text: () => string) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!name) return
    const title = document.title
    const before = () => {
      flushSync(() => setReady(true))
      document.title = name
    }
    const after = () => {
      document.title = title
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      after()
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [name])

  async function print() {
    setReady(true)
    // Hidden text doesn't load its font, so ask for it; don't hold up printing for long.
    const font = document.fonts.load('16px "Source Sans 3 Variable"', text()).catch(() => {})
    await Promise.race([font, new Promise((resolve) => setTimeout(resolve, 2000))])
    window.print()
  }

  return { ready, print }
}
