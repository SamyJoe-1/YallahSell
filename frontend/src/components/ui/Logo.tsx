import { cn } from "@/lib/cn";

/**
 * Type-only wordmark. The guidelines shipped no logo asset ("the mark is
 * type-only"), so we render the name with the brand cursor/click glyph.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-display", className)}>
      <span className="grid h-8 w-8 place-items-center rounded-[var(--radius-md)] bg-primary-600 text-white shadow-sm">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
        </svg>
      </span>
      <span className="text-lg font-bold tracking-tight text-[var(--text)]">
        Click<span className="text-primary-600 dark:text-primary-300">share</span>
      </span>
    </span>
  );
}
