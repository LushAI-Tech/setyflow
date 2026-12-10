/** `%` and `_` are wildcards in LIKE; match them literally in a search. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** `ILIKE` pattern for "contains `q`". */
export const containsPattern = (q: string) => `%${escapeLike(q)}%`;
