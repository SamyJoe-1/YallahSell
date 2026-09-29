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
