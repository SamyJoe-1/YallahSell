/**
 * The dashboard shell, drawn as a skeleton, shown while the auth check
 * (`me()`) is in flight.
 *
 * WHY THIS REPLACED A CENTRED "Loading…". The shell used to render a single
 * line of muted text in the middle of an otherwise empty viewport for the whole
 * duration of the round-trip. That is the worst of both worlds: it tells the
 * user nothing about what is coming, and when the data lands the entire layout
 * appears at once, so every pixel shifts.
 *
 * The dashboard's geometry is FIXED — a 250px rail, a 64px topbar, a stat row,
 * a wide panel beside a narrow one. None of that depends on what `me()`
 * returns; only the contents do. So the honest loading state is the real
 * layout with its content greyed out: the user reads the shape of the page
 * immediately, and the swap to live data moves nothing.
 *
 * It is `aria-hidden` with a single polite live region carrying the actual
 * announcement — a screen reader should hear "Loading dashboard", not be walked
 * through forty empty decorative boxes.
 *
 * Pure CSS animation, no JS, no state. Under `prefers-reduced-motion` the
 * shimmer drops to a flat fill (see globals.css) and the layout still reads.
 */
export function DashboardSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="flex h-dvh overflow-hidden bg-[var(--surface-page)]"
    >
      <span className="sr-only">Loading dashboard…</span>

      {/* ── Sidebar rail ── */}
      <div
        aria-hidden
        className="hidden shrink-0 flex-col gap-6 border-e border-[var(--border)] bg-[var(--surface)] p-4 lg:flex"
        style={{ width: "var(--sidebar-w)" }}
      >
        {/* Brand lockup */}
        <div className="flex items-center gap-2.5">
          <div className="cs-skeleton h-9 w-9 shrink-0 rounded-[var(--radius-md)]" />
          <div className="cs-skeleton h-4 w-28 rounded" />
        </div>

        {/* Nav groups — two clusters, because that is what the real rail has */}
        <div className="flex flex-col gap-1.5">
          <div className="cs-skeleton mb-1 h-2.5 w-16 rounded" />
          {[0, 1, 2, 3].map((i) => (
            <NavRow key={i} i={i} />
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="cs-skeleton mb-1 h-2.5 w-20 rounded" />
          {[0, 1, 2].map((i) => (
            <NavRow key={i} i={i} />
          ))}
        </div>
      </div>

      {/* ── Main column ── */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <div
          aria-hidden
          className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 sm:px-7"
          style={{ height: "var(--navbar-h)" }}
        >
          <div className="cs-skeleton h-8 w-8 rounded-[var(--radius-md)] lg:hidden" />
          <div className="cs-skeleton h-3.5 w-40 rounded" />
          <div className="flex-1" />
          <div className="cs-skeleton hidden h-8 w-48 rounded-full sm:block" />
          <div className="cs-skeleton h-8 w-8 rounded-full" />
          <div className="cs-skeleton h-8 w-8 rounded-full" />
          <div className="cs-skeleton h-8 w-8 rounded-full" />
        </div>

        {/* Content */}
        <div aria-hidden className="min-h-0 flex-1 overflow-hidden px-4 py-5 sm:px-7 sm:py-6">
          {/* Page heading */}
          <div className="cs-skeleton h-6 w-52 rounded" />
          <div className="cs-skeleton cs-skeleton-2 mt-2 h-3 w-72 max-w-full rounded" />

          {/* Stat row */}
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-center gap-2.5">
                  <div className={`cs-skeleton ${stagger(i)} h-8 w-8 rounded-[var(--radius-md)]`} />
                  <div className={`cs-skeleton ${stagger(i)} h-2.5 w-20 rounded`} />
                </div>
                <div className={`cs-skeleton ${stagger(i)} mt-3.5 h-7 w-24 rounded`} />
                <div className={`cs-skeleton ${stagger(i)} mt-2 h-2.5 w-16 rounded`} />
              </div>
            ))}
          </div>

          {/* Wide panel + side panel */}
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="cs-skeleton h-3.5 w-36 rounded" />
              {/* A bar-chart silhouette: varied heights read as a chart, a row
                  of equal blocks reads as a glitch. */}
              <div className="mt-5 flex h-40 items-end gap-2">
                {[45, 70, 38, 88, 60, 76, 52, 94, 66, 41, 80, 58].map((h, i) => (
                  <div
                    key={i}
                    className={`cs-skeleton ${stagger(i)} min-w-0 flex-1 rounded-t`}
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="cs-skeleton h-3.5 w-28 rounded" />
              <div className="mt-4 flex flex-col gap-3.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className={`cs-skeleton ${stagger(i)} h-8 w-8 shrink-0 rounded-full`} />
                    <div className="min-w-0 flex-1">
                      <div className={`cs-skeleton ${stagger(i)} h-2.5 w-full rounded`} />
                      <div className={`cs-skeleton ${stagger(i)} mt-1.5 h-2.5 w-2/3 rounded`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function NavRow({ i }: { i: number }) {
  return (
    <div className="flex items-center gap-2.5 py-1.5">
      <div className={`cs-skeleton ${stagger(i)} h-4 w-4 shrink-0 rounded`} />
      <div
        className={`cs-skeleton ${stagger(i)} h-2.5 rounded`}
        /* Varied widths so the rail reads as a list of differently-named links
           rather than a stack of identical bars. */
        style={{ width: `${[68, 84, 56, 76][i % 4]}%` }}
      />
    </div>
  );
}

/** Cycles the four stagger delays defined in globals.css. */
function stagger(i: number): string {
  return ["", "cs-skeleton-2", "cs-skeleton-3", "cs-skeleton-4"][i % 4];
}
