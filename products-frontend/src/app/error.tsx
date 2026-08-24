"use client";

/**
 * App-wide error boundary — the safety net for every route that does NOT have
 * its own `error.tsx` (all of them except product/[slug], which has a more
 * specific one for its deliberate rethrow — see that file's docstring).
 *
 * Before this file existed, there was NO error boundary anywhere in the app:
 * an unexpected throw during a Server Component render fell straight through
 * to Next's own generic crash UI. This is the same friendly/dev-detail split
 * used everywhere else in the catalog (CatalogError), just wired as the
 * last-resort catch instead of a fetcher-level `{ data, error }` result.
 *
 * Sits as a sibling of the root layout, so the navbar/footer chrome stays
 * mounted and only the page content is replaced — a crash never takes the
 * whole shell down with it.
 */
import { CatalogError } from "@/components/shell/CatalogError";
import { useBoundaryFault } from "@/lib/boundary-fault";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Without this the visitor sees the failure and the operator sees nothing.
  useBoundaryFault(error, "products-frontend:boundary:root");
  return <CatalogError detail={error.message} onRetry={reset} />;
}
