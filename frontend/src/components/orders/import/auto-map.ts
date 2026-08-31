import type { ImportColumn } from "@/lib/api/order-intake";

/**
 * Guess which of the operator's spreadsheet columns is which of ours.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THE MAPPING STEP EXISTS AT ALL
 * ═════════════════════════════════════════════════════════════════════════════
 * Nobody uses the template. They export from Shopify, from a Google Sheet a
 * colleague built in 2021, from a delivery company's portal — and the
 * client-name column is called `client_name`, `Customer`, `اسم العميل` or
 * `Full Name`. A fixed column order would reject every real file on the first
 * screen.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ AND WHY THE GUESS IS ALWAYS OVERRIDABLE
 * ═════════════════════════════════════════════════════════════════════════════
 * This is a heuristic and it will be wrong sometimes. A guess the operator
 * cannot correct is worse than no guess — it imports two thousand phone numbers
 * into the address column. So this only ever SEEDS the selects; the operator
 * owns every one of them, and a field it could not place is left blank rather
 * than filled with the least-bad option.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ GLOBAL GREEDY, NOT FIELD-BY-FIELD
 * ═════════════════════════════════════════════════════════════════════════════
 * Scoring one field at a time and taking its best header is the obvious
 * implementation and it is wrong: `Address` walks the list first, sees a column
 * called "National Address", matches its own alias inside it, and claims it —
 * so the real `Address` column is left over for `National Address`, and both
 * are backwards. Instead EVERY (field, header) pair is scored, the pairs are
 * sorted by confidence, and the strongest claim wins each header outright. The
 * "national address"→NationalAddress pair scores higher than "national
 * address"→Address, so it is settled before Address gets a turn.
 *
 * The alias lists live on the SERVER (`order-import.constants.ts`) and arrive
 * with `orderImportColumns`. A second copy here is how a template stops
 * matching the parser it was made for.
 */

/** field key → the index of the operator's column, or null for "not in my sheet". */
export type ColumnMap = Record<string, number | null>;

/**
 * Fold a heading down to something comparable.
 *
 * `Client Name`, `client_name`, `CLIENT-NAME` and `Client  Name ` are one
 * heading. Arabic letters are preserved (the alias lists carry Arabic), which
 * is why this cannot be a plain `[^a-z0-9]` strip.
 */
export function normaliseHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[_\-./\\|]+/g, " ")
    // Everything that is not a letter, a digit or a space, in ANY script.
    .replace(/[^\p{L}\p{N} ]+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** How strongly does `header` look like it holds `field`? 0 = not at all. */
function score(header: string, field: ImportColumn): number {
  if (!header) return 0;

  const label = normaliseHeader(field.label);
  // An exact match on our own label is as certain as this gets — it means they
  // did start from the template. Nothing may outrank it.
  if (header === label) return 10_000;

  let best = 0;
  for (const rawAlias of field.aliases) {
    const alias = normaliseHeader(rawAlias);
    if (!alias) continue;

    if (header === alias) {
      // Longer aliases are more specific: "national address" beating "address"
      // on the same header is the entire reason length is in the score.
      best = Math.max(best, 5_000 + alias.length);
      continue;
    }
    // Word-boundary containment, not substring: without it "area" matches
    // "Areal Weight" and "tel" matches "Hotel", and both do so confidently.
    const bounded = new RegExp(`(^| )${escapeRegExp(alias)}( |$)`);
    if (bounded.test(header)) {
      best = Math.max(best, 2_000 + alias.length * 10 - header.length);
      continue;
    }
    if (header.length >= 3 && alias.includes(header)) {
      best = Math.max(best, 800 + header.length);
    }
  }
  return best;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Seed the mapping.
 *
 * @param headers the operator's own first row, verbatim
 * @param fields  our columns, from `orderImportColumns`
 */
export function autoMap(
  headers: readonly string[],
  fields: readonly ImportColumn[],
): ColumnMap {
  const normalised = headers.map(normaliseHeader);

  const candidates: Array<{ field: string; index: number; score: number }> = [];
  for (const field of fields) {
    normalised.forEach((header, index) => {
      const s = score(header, field);
      if (s > 0) candidates.push({ field: field.key, index, score: s });
    });
  }

  // Strongest claim first. Ties break on the earlier column, so a sheet with
  // two equally-named columns takes the leftmost — which is the one the
  // operator is looking at.
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);

  const map: ColumnMap = {};
  for (const field of fields) map[field.key] = null;
  const takenHeaders = new Set<number>();

  for (const c of candidates) {
    // One header feeds one field, and one field reads one header. Allowing a
    // header to be claimed twice is how Quantity and COD Amount both end up
    // reading the "Total" column.
    if (map[c.field] !== null || takenHeaders.has(c.index)) continue;
    map[c.field] = c.index;
    takenHeaders.add(c.index);
  }
  return map;
}

/** Required fields the operator still has to place. */
export function missingRequired(
  map: ColumnMap,
  fields: readonly ImportColumn[],
): ImportColumn[] {
  return fields.filter((f) => f.required && map[f.key] === null);
}
