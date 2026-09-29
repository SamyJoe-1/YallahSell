/**
 * The one search rule for every entity filter / typeahead (owner-directed):
 *
 *   • digits ONLY  → the user is looking up an ID, 100%. Text fields are not
 *                    consulted at all.
 *   • any other char → a text search. The id is NOT consulted.
 *
 * Text is split on whitespace: every word must match some field (AND across
 * words, OR across fields), so "john doe" finds first="john" + last="doe".
 *
 * `id` is a JS bigint; 18 digits is the widest a BIGINT id can be without
 * risking overflow on the way in.
 */
export interface ParsedSearch {
  /** Set when the whole query is digits — search by id only. */
  id: bigint | null;
  /** Set otherwise — the whitespace-split words to match against text. */
  words: string[];
}

export function parseSearch(raw?: string | null): ParsedSearch {
  const q = (raw ?? '').trim();
  if (!q) return { id: null, words: [] };
  if (/^\d{1,18}$/.test(q)) return { id: BigInt(q), words: [] };
  return { id: null, words: q.split(/\s+/).filter(Boolean) };
}

/**
 * Builds the `where` fragment for a parsed search, or `undefined` when the
 * query is empty. `fieldsFor(word)` returns the OR-ed text conditions for one
 * word; `idWhere(id)` returns the id condition (Int-keyed tables pass a
 * Number-converting one, and get `{ id: -1 }`-style "no match" via null).
 */
export function searchWhere<T>(
  raw: string | null | undefined,
  fieldsFor: (word: string) => T[],
  idWhere: (id: bigint) => T | null,
): { AND: { OR: T[] }[] } | { OR: T[] } | undefined {
  const { id, words } = parseSearch(raw);
  if (id !== null) {
    const cond = idWhere(id);
    // Not representable as this table's id (e.g. beyond INT range): nothing
    // can match, and that is the honest answer — not a text fallback.
    return { OR: cond ? [cond] : [] };
  }
  if (!words.length) return undefined;
  return { AND: words.map((w) => ({ OR: fieldsFor(w) })) };
}

/** BigInt → Number for Int-keyed tables; null when it cannot be a valid id. */
export function intId(id: bigint): number | null {
  return id <= 2_147_483_647n ? Number(id) : null;
}
