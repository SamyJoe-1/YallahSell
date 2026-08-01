/**
 * Descriptions are authored as HTML (see SpecPanel) but plain-text surfaces —
 * <meta description>, JSON-LD — need the prose without markup or they'd emit
 * literal tags, or truncate mid-tag.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
