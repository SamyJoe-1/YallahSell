import { cn } from "@/lib/cn";

/**
 * Type-only wordmark. The guidelines shipped no logo asset ("the mark is
 * type-only"), so we render the name with the brand cursor/click glyph.
 */
type LogoTone = "auto" | "on-dark";

/**
 * "auto" follows the site theme via var(--text) — use on surfaces that
 * themselves follow the theme. "on-dark" is for surfaces that are always
 * dark regardless of site theme (e.g. the footer's glass chip) — it renders
 * fixed light text instead of a theme-tracking one, since the theme's own
 * text colour can't be trusted to contrast against a surface that doesn't
 * change with it.
 */
export function Logo({ className, tone = "auto" }: { className?: string; tone?: LogoTone }) {
  const onDark = tone === "on-dark";
  return (
    <span className={cn("inline-flex items-center gap-2 font-display", className)}>
      <span className="grid h-8 w-8 place-items-center rounded-[var(--radius-md)] bg-primary-600 text-white shadow-sm">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
        </svg>
      </span>
      <span className={cn("text-lg font-bold tracking-tight", onDark ? "text-[#e6edf3]" : "text-[var(--text)]")}>
        Click<span className={onDark ? "text-primary-300" : "text-primary-600 dark:text-primary-300"}>share</span>
      </span>
    </span>
  );
}
