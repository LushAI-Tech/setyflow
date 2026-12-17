/** `  john   newton ` → `john newton` (NFC, trimmed, single spaces). */
export function normalizeWriterName(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}
