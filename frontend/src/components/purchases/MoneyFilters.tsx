"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { fetchPurchaseProducts } from "@/lib/api/purchases";
import { FilterPanel } from "@/components/table/FilterPanel";
import { FilterGlyph, XIcon } from "@/components/table/icons";
import type { FilterDef } from "@/components/table/types";
import { useTableState } from "@/components/table/useTableState";
import { Icon } from "@/components/shell/icons";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { useCountryName, usePurchaseOptions } from "./ui";

/** Labels of the products seen in the picker, so the pill can name them. */
const productNames = new Map<string, string>();
const loadProducts = async (search: string): Promise<Array<{ value: string; label: string }>> => {
  const { rows } = await fetchPurchaseProducts(new URLSearchParams({ page: "1", perPage: "25", search }));
  return rows.map((p) => {
    productNames.set(String(p.id), p.title);
    return { value: String(p.id), label: p.title };
  });
};

/**
 * The tables' Filters button, pop-up and pills, for a page with no table, and the
 * currency its numbers are shown in (`shown` = now). The URL holds the values.
 */
export function MoneyFilters({ shown, children }: { shown?: string; children?: React.ReactNode }) {
  const { t } = useI18n();
  const nameOf = useCountryName();
  const { suppliers, countries, currencies } = usePurchaseOptions();
  const [open, setOpen] = React.useState(false);
  const [picking, setPicking] = React.useState(false);

  const filters = React.useMemo<FilterDef[]>(() => {
    const country = countries.map((c) => ({ value: String(c.id), label: nameOf(c) }));
    return [
      { key: "search", label: t("pur.search"), kind: "search", placeholder: t("pur.searchHint") },
      { key: "statuses", label: t("col.status"), kind: "tagselect", placeholder: t("table.any"), options: (["pending", "payment_approval", "processing", "finished", "cancelled"] as const).map((s) => ({ value: s, label: t(`pur.status.${s}`) })) },
      { key: "supplierIds", label: t("pur.supplier"), kind: "tagselect", placeholder: t("table.any"), options: suppliers.map((s) => ({ value: String(s.id), label: s.name })) },
      { key: "countryId", label: t("pur.fromCountry"), kind: "select", searchable: true, options: country },
      { key: "toCountryId", label: t("pur.toCountry"), kind: "select", searchable: true, options: country },
      { key: "productId", label: t("pur.product"), kind: "asyncselect", loadOptions: loadProducts, resolveLabel: (v) => productNames.get(v) },
      { key: "dateField", label: t("pur.dateField"), kind: "select", options: (["created", "finished", "updated", "deadline"] as const).map((v) => ({ value: v, label: t(`pur.dateType.${v}`) })) },
    ];
  }, [t, nameOf, suppliers, countries]);
  const table = useTableState(filters);

  const pills = filters.flatMap((f) => {
    const values = [table.state.values[f.key] ?? []].flat();
    if (values.length === 0) return [];
    const label = (v: string): string => f.options?.find((o) => o.value === v)?.label ?? f.resolveLabel?.(v) ?? v;
    return [{ key: f.key, text: `${f.label}: ${values.map(label).join(", ")}` }];
  });

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} aria-expanded={open}>
        <FilterGlyph />
        {t("table.filters")}
        {table.activeCount > 0 && <span className="ms-1 rounded-full bg-primary-600 px-1.5 text-[10px] font-bold text-white">{table.activeCount}</span>}
      </Button>
      <Button size="sm" variant="outline" onClick={() => setPicking(true)}>
        <Icon name="coins" size={14} />
        {t("pur.changeCurrency")}
      </Button>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {pills.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => table.clearFilter(p.key)}
            className="inline-flex max-w-[16rem] items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs hover:border-danger hover:text-danger"
            title={t("table.removeFilter")}
          >
            <span className="truncate">{p.text}</span>
            <span aria-hidden="true">✕</span>
          </button>
        ))}
        {table.activeCount > 0 && (
          <button type="button" onClick={table.clearAll} className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline">
            <XIcon />
            {t("table.clearAll")}
          </button>
        )}
      </div>
      {children}
      <FilterPanel open={open} onClose={() => setOpen(false)} filters={filters} state={table.state} onApply={table.applyFilters} onClear={table.clearAll} showDate t={t} />
      <Modal open={picking} onClose={() => setPicking(false)} size="sm" title={t("pur.changeCurrency")}>
        <Select
          aria-label={t("pur.currency")}
          options={currencies.map((c) => ({ value: c, label: c }))}
          value={shown ? { value: shown, label: shown } : null}
          onChange={(o) => {
            table.setFilter("currency", o?.value);
            setPicking(false);
          }}
        />
      </Modal>
    </div>
  );
}
