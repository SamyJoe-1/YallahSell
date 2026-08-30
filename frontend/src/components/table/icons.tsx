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
