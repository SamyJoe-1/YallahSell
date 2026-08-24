"use client";

/**
 * Error boundary for the product detail route.
 *
 * WHY THIS EXISTS. `fetchProduct` (lib/catalog.ts) deliberately RETHROWS on a
 * real API failure instead of returning null — a null there means "unknown
 * slug", and collapsing "the backend is down" into the same 404 would be the
 * single most misleading message this page could show a seller. That design
 * is correct, but it was only half-built: there was no `error.tsx` anywhere in
 * this app to catch the throw, so it fell through to Next's own generic crash
 * screen (a raw "fetch failed" — a full stack overlay in dev, a blank
 * "Application error" in production). Every OTHER catalog route uses a
 * `*Safe` fetcher that swallows failure into a `{ data, error }` pair and
 * degrades in place (see CatalogError in HomeView / ListingView) — this file
 * is what gives the ONE route that intentionally throws an equally graceful
 * landing, instead of Next's default.
 *
 * `error.tsx` must be a Client Component (React error boundary requirement),
 * which is also why the retry has to be wired here rather than in
 * `fetchProduct` itself: `reset()` re-invokes the boundary's server children,
 * which re-runs `fetchProduct` from scratch — the natural "the backend might
 * be back now" action for a fault that started as a raw network failure and
 * may well be transient (a restart, a deploy, a blip).
 *
 * Note this catches the SEGMENT'S error only — `notFound()` in page.tsx still
 * renders the 404 UI, untouched. This boundary only ever sees real throws.
 */
import { CatalogError } from "@/components/shell/CatalogError";
import { useBoundaryFault } from "@/lib/boundary-fault";

export default function ProductError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useBoundaryFault(error, "products-frontend:boundary:product");
  return <CatalogError detail={error.message} onRetry={reset} />;
}
