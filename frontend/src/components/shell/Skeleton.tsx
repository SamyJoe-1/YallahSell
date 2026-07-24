import { cn } from "@/lib/cn";

/**
 * Skeleton primitives for the dashboard.
 *
 * The rule these encode: if a surface knows its own shape before it knows its
 * data, it renders that shape greyed out rather than a line of text. A panel
 * that swaps "Loading settings…" for a four-field form makes everything below
 * it jump; a panel that swaps four grey fields for four real ones does not.
 *
 * `Spinner` is the exception, for the cases where the shape genuinely is not
 * known ahead of time (an inline action, a button in flight) — there, a
 * skeleton would be a guess and a spinner is honest.
 */

/** One shimmering block. Give it a size; it has no opinion of its own. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("cs-skeleton rounded", className)} />;
}

/**
 * A run of text lines. The last line is short, because real paragraphs end
 * mid-line and a stack of equal-width bars reads as a loading bug.
 */
export function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div aria-hidden className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className={cn("h-2.5", i === lines - 1 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  );
}

/**
 * Placeholder for a card whose contents are still loading — a title bar and a
 * few body lines inside the card's real border, so the card does not resize
 * when the data lands.
 */
export function SkeletonPanel({
  lines = 3,
  className,
  label = "Loading…",
}: {
  lines?: number;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={cn("w-full", className)}
    >
      <span className="sr-only">{label}</span>
      <Skeleton className="h-3.5 w-32" />
      <SkeletonText lines={lines} className="mt-4" />
    </div>
  );
}

/**
 * A grid of card placeholders — for lists whose row count is unknown but whose
 * row SHAPE is not.
 */
export function SkeletonCards({
  count = 3,
  className,
  label = "Loading…",
}: {
  count?: number;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={cn("grid gap-4 md:grid-cols-2 xl:grid-cols-3", className)}
    >
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4"
        >
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-8 w-8 shrink-0 rounded-[var(--radius-md)]" />
            <Skeleton className="h-3 w-28" />
          </div>
          <SkeletonText lines={3} className="mt-4" />
        </div>
      ))}
    </div>
  );
}

/**
 * A ring spinner, for in-flight work with no predictable shape.
 *
 * Under `prefers-reduced-motion` it slows to 2.5s rather than stopping: a
 * frozen spinner reads as a hung app, which is a worse failure than motion.
 */
export function Spinner({
  className,
  label,
}: {
  className?: string;
  label?: string;
}) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-busy={label ? true : undefined}
      className={cn("inline-flex items-center gap-2", className)}
    >
      <span
        aria-hidden
        className="h-4 w-4 shrink-0 rounded-full border-2 border-[color-mix(in_srgb,var(--color-primary-500)_22%,transparent)] border-t-[var(--color-primary-500)] motion-safe:animate-[cs-boot-spin_0.8s_linear_infinite] motion-reduce:animate-[cs-boot-spin_2.5s_linear_infinite] dark:border-[color-mix(in_srgb,var(--color-primary-400)_22%,transparent)] dark:border-t-[var(--color-primary-400)]"
      />
      {label && <span className="text-sm text-[var(--text-muted)]">{label}</span>}
    </span>
  );
}
