/** The "clear filters" mark. Always paired with red text — clearing wipes
    out a view someone just built, and it must read as a deliberate, visible
    action rather than a quiet link. Shared by DataTable, FilterPanel and
    EmptyState so every "Clear filters" control in the app matches. */
export function XIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  );
}

/** Sort carets — a fixed up/down pair per sortable column header, not one
    glyph that swaps. The pair stays in the header at all times (dimmed) so a
    column reads as "sortable" even before it's touched; whichever direction
    is active gets full opacity plus a glow, the other half stays dim — that
    contrast IS the "asc / desc / none" state, no separate label needed. */
export function CaretUpIcon({ className }: { className?: string }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M12 7 19 16H5Z" />
    </svg>
  );
}

export function CaretDownIcon({ className }: { className?: string }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M12 17 5 8h14Z" />
    </svg>
  );
}

/* ── Mobile header / search-sheet glyphs ─────────────────────────────────────
   Outline, 2px stroke, sized by the square button that holds them. */
const glyph = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

export function SearchGlyph() {
  return (
    <svg {...glyph}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-3.6-3.6" />
    </svg>
  );
}

export function FilterGlyph() {
  return (
    <svg {...glyph}>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

export function PlusGlyph() {
  return (
    <svg {...glyph} strokeWidth={2.4}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
