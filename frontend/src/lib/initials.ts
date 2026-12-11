/**
 * Two-letter initials for a name: first and last words' first letters
 * ("John Newton" → "JN"), or the first two letters of a single word
 * ("Traditional" → "TR"). Punctuation and digits are ignored.
 */
export function initials(name: string): string {
  const words = name
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean)
  if (!words.length) return '?'
  const letters = words.length === 1 ? [...words[0]].slice(0, 2) : [[...words[0]][0], [...words[words.length - 1]][0]]
  return letters.join('').toLocaleUpperCase()
}

/** A stable hue (0–359) for a name, so each writer keeps the same colour. */
export function nameHue(name: string): number {
  let hash = 0
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)!) | 0
  return Math.abs(hash) % 360
}
