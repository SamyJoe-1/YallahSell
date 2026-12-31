/**
 * The one type-to-filter rule for every option list in a filter pop-up
 * (mirror of the server rule in backend/src/common/search-query.ts):
 *
 *   • digits ONLY    → an id lookup: the option whose `value` IS that id.
 *   • any other char → a text search on the LABEL, every word must appear
 *                      (any order, case-insensitive). The value is not read.
 */
export function matchOption(
  option: { value: string; label: string },
  input: string,
): boolean {
  const q = input.trim();
  if (!q) return true;
  if (/^\d+$/.test(q)) return option.value === q;
  const label = option.label.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => label.includes(w));
}

/** Cells copied from Excel / Google Sheets: one per line, columns split by tabs. */
export function pastedCells(text: string): string[] {
  return [...new Set(text.split(/[\r\n\t]+/).map((c) => c.trim()).filter(Boolean))];
}

/**
 * The options one pasted cell names. EXACT only (case-insensitive): the server
 * search is a "contains", so a loose rule would turn "AB-1" into "AB-10".
 * A cell may be the whole label or one part of a composed one: "CODE · Red — Lamp",
 * "Egypt (EG)", "#24 username". Several options can share a name; all are
 * returned. The id is the fallback, read only when no label matches.
 */
export function matchPasted<O extends { value: string; label: string }>(
  options: O[],
  cell: string,
): O[] {
  const q = cell.toLowerCase();
  const byLabel = options.filter((o) => {
    const label = o.label.trim().toLowerCase();
    return (
      label === q ||
      label.replace(/^#\d+\s+/, "") === q ||
      label.split(/\s+[·—]\s+|\s*\(|\)/).some((part) => part.trim() === q)
    );
  });
  return byLabel.length ? byLabel : options.filter((o) => o.value.toLowerCase() === q.replace(/^#(?=\d+$)/, ""));
}
