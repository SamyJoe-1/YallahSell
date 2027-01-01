"use client";

import * as React from "react";
import { FilterPanel } from "@/components/table/FilterPanel";
import { FilterGlyph, XIcon } from "@/components/table/icons";
import type { FilterDef, TableState } from "@/components/table/types";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { NO_FILTERS, type CpFilterOptions, type CpFilters } from "@/lib/api/customPlatform";
import { useI18n } from "@/lib/i18n";
import type { Product } from "./ProductsPanel";

type Values = TableState["values"];

/** Only what differs from the defaults, so an untouched feed shows no pill. */
const toValues = (f: CpFilters): Values => ({
  search: f.search || undefined,
  type: f.type === NO_FILTERS.type ? undefined : f.type,
  countries: f.countries.length ? f.countries : undefined,
  categoryIds: f.categoryIds.length ? f.categoryIds.map(String) : undefined,
  availability: f.availability === "any" ? undefined : String(f.availability === "yes"),
});

/** Same canonical form as the server, so picking the same things again is not a change. */
const fromValues = (v: Values): CpFilters => ({
  search: String(v.search ?? "").trim().replace(/\s+/g, " ").slice(0, 100),
  type: (v.type as CpFilters["type"] | undefined) ?? NO_FILTERS.type,
  countries: [v.countries ?? []].flat().sort(),
  categoryIds: [v.categoryIds ?? []].flat().map(Number).sort((a, b) => a - b),
  availability: v.availability === undefined ? "any" : v.availability === "true" ? "yes" : "no",
});

/**
 * Which products the feed sends: the tables' Filters button, pop-up and pills, plus a
 * small preview. State lives in the form, not the URL: these are saved settings.
 */
export function FeedFilters({
  value,
  onChange,
  options,
  preview,
  loading,
}: {
  value: CpFilters;
  onChange: (f: CpFilters) => void;
  options: CpFilterOptions;
  preview: { samples: Product[]; total: number } | null;
  loading: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [showing, setShowing] = React.useState(false);

  const defs = React.useMemo<FilterDef[]>(
    () => [
      { key: "search", label: "Search", kind: "search", placeholder: "Search by name, SKU or product ID" },
      {
        key: "type",
        label: "Type",
        kind: "select",
        placeholder: "Dropshipping",
        options: [
          { value: "dropshipping", label: "Dropshipping" },
          { value: "services", label: "Services" },
          { value: "all", label: "All" },
        ],
      },
      { key: "countries", label: t("col.country"), kind: "tagselect", placeholder: t("table.any"), options: options.countries },
      { key: "categoryIds", label: t("col.category"), kind: "tagselect", placeholder: t("table.any"), options: options.categories },
      { key: "availability", label: "Availability", kind: "bool" },
    ],
    [t, options],
  );

  const state = React.useMemo<TableState>(
    () => ({ page: 1, perPage: 25, dir: "desc", datePreset: "all", values: toValues(value) }),
    [value],
  );
  const pills = defs.flatMap((f) => {
    const values = [state.values[f.key] ?? []].flat();
    if (values.length === 0) return [];
    const name = (v: string): string =>
      f.kind === "bool" ? t(v === "true" ? "common.yes" : "common.no") : (f.options?.find((o) => o.value === v)?.label ?? v);
    return [{ key: f.key, text: `${f.label}: ${values.map(name).join(", ")}` }];
  });
  const clear = (): void => onChange(NO_FILTERS);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} aria-expanded={open}>
        <FilterGlyph />
        {t("table.filters")}
        {pills.length > 0 && <span className="ms-1 rounded-full bg-primary-600 px-1.5 text-[10px] font-bold text-white">{pills.length}</span>}
      </Button>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 max-sm:order-last max-sm:basis-full max-sm:empty:hidden">
        {pills.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onChange(fromValues({ ...state.values, [p.key]: undefined }))}
            className="inline-flex max-w-[16rem] items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs hover:border-danger hover:text-danger"
            title={t("table.removeFilter")}
          >
            <span className="truncate">{p.text}</span>
            <span aria-hidden="true">✕</span>
          </button>
        ))}
        {pills.length > 0 && (
          <button type="button" onClick={clear} className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline">
            <XIcon />
            {t("table.clearAll")}
          </button>
        )}
      </div>
      <Button size="sm" variant="outline" className="ms-auto" loading={loading} disabled={!preview?.total} onClick={() => setShowing(true)}>
        Preview ({preview?.total ?? 0})
      </Button>

      <FilterPanel
        open={open}
        onClose={() => setOpen(false)}
        filters={defs}
        state={state}
        onApply={(v) => onChange(fromValues(v))}
        onClear={clear}
        showDate={false}
        t={t}
      />
      <Modal
        open={showing}
        onClose={() => setShowing(false)}
        size="lg"
        title="Preview"
        description={preview ? `First ${preview.samples.length} of ${preview.total} products` : undefined}
      >
        <ul className="divide-y divide-[var(--border)]">
          {preview?.samples.map((p) => (
            <li key={p.id} className="flex gap-3 py-3 text-sm">
              {p.images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element -- preview thumbnail
                <img src={p.images[0]} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded border border-[var(--border)] object-cover" />
              ) : (
                <span className="h-12 w-12 shrink-0 rounded border border-[var(--border)] bg-[var(--surface-muted)]" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.title || "—"}</div>
                <ul className="mt-1 space-y-0.5 text-xs text-[var(--text-body)]">
                  {p.skus.map((s, i) => (
                    <li key={i} className="flex flex-wrap justify-between gap-x-3">
                      <span dir="ltr">{s.sku}</span>
                      <span>
                        {s.country} · {s.price ?? "—"} {s.currency} · {t("col.stock")} {s.stock}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
