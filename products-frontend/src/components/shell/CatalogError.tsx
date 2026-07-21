"use client";

/**
 * Shown when the catalog API could not be reached.
 *
 * The distinction this component exists to make: "the API is down" and "there
 * are no products" are completely different problems, and rendering both as a
 * blank page wastes everyone's time. The visitor-facing copy stays friendly and
 * generic; the technical reason is dev-only (§7 — clear for users, detailed for
 * developers, internals never exposed publicly).
 */
import { useI18n } from "@/lib/i18n";

export function CatalogError({ detail }: { detail?: string | null }) {
  const { t } = useI18n();
  const isDev = process.env.NODE_ENV !== "production";

  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6">
      <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-[var(--radius-xl)] bg-danger/10 text-2xl">
        ⚠️
      </div>
      <h2 className="font-display text-xl font-bold">{t("error.title")}</h2>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        {t("error.body")}
      </p>

      {isDev && detail && (
        <pre className="mt-6 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-start font-mono text-xs text-[var(--text-muted)]">
          {detail}
          {"\n\n"}
          Checklist:
          {"\n"}• Backend running on :4000 (npm run start:dev in backend/)
          {"\n"}• CATALOG_DATABASE_URL set in backend/.env
          {"\n"}• 001_catalog_expansion.sql applied to the catalog schema
        </pre>
      )}
    </div>
  );
}
