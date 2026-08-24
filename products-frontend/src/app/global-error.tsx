"use client";

/**
 * Last-resort boundary — the only one that catches a throw in the ROOT LAYOUT
 * itself.
 *
 * `app/error.tsx` sits INSIDE the root layout, so it can only catch what
 * renders beneath it. If the layout throws (a provider, the i18n bootstrap,
 * the shell chrome), React unmounts everything including that boundary, and
 * without this file the visitor gets Next's raw unstyled crash page and the
 * platform logs nothing at all.
 *
 * ▲ MUST render its own <html> and <body>. It REPLACES the root layout rather
 * than nesting inside it, so there is no document shell to inherit — omitting
 * them renders a blank page.
 *
 * Deliberately self-contained: no `CatalogError`, no i18n, no design tokens.
 * Every one of those reaches for context this boundary cannot assume survived
 * — and a crash handler whose own dependencies can crash is not a handler.
 * Inline styles for the same reason: the stylesheet may be the thing that
 * failed. Plain English only, since the locale provider is exactly what may
 * have died.
 */
import { useBoundaryFault } from "@/lib/boundary-fault";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useBoundaryFault(error, "products-frontend:boundary:global");

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          background: "#fff",
          color: "#111",
        }}
      >
        <main style={{ maxWidth: "32rem", padding: "2rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 700, margin: "0 0 .5rem" }}>
            Something went wrong
          </h1>
          <p style={{ margin: "0 0 1.5rem", color: "#555", lineHeight: 1.5 }}>
            This is on us, not you. Please try again in a moment.
          </p>
          {/* The digest is the only identifier that ties what the visitor saw to
              the server-side log entry for the same crash. Shown so it can be
              quoted in a support message. */}
          {error.digest && (
            <p
              style={{
                margin: "0 0 1.5rem",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                fontSize: ".75rem",
                color: "#888",
              }}
            >
              Reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              padding: ".625rem 1.25rem",
              fontSize: ".875rem",
              fontWeight: 600,
              color: "#fff",
              background: "#111",
              border: 0,
              borderRadius: ".5rem",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
