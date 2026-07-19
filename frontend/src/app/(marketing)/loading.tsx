/**
 * Streaming fallback for every marketing route. The SPA overlay
 * (NavigationLoaderProvider) covers client transitions and the boot splash
 * covers full document loads; this is the third case — a server segment still
 * streaming — so a route change never shows a blank frame.
 */
export default function MarketingLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex min-h-[70vh] items-center justify-center"
    >
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--surface)]/85 shadow-lg backdrop-blur-sm">
        <svg
          className="h-9 w-9 animate-spin text-primary-500 motion-reduce:animate-[spin_2.5s_linear_infinite] dark:text-primary-400"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle
            className="opacity-20"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path
            d="M12 2a10 10 0 0 1 10 10"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
