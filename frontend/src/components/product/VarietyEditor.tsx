"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/form/Field";
import { popup } from "@/lib/notify";
import {
  combinations,
  isApplied,
  MAX_COMBINATIONS,
  slugKey,
  type VarietyGroupDraft,
  type VarietyValueDraft,
} from "@/lib/product-varieties";

/**
 * VARIANTS — deliberately small.
 *
 *   A variant (Colour, Size…)   a label in English and Arabic. Its key is made
 *                               from the English one: lowercase, spaces → dashes.
 *   A value (Black, XL…)        an English and an Arabic label and a DEFAULT SKU,
 *                               plus a ✓.
 *
 * A value does nothing until its ✓ is pressed. Pressing it adds a SKU for
 * every owner (the platform in each market, and every Services merchant) that
 * starts with the default SKU — and from then on each owner's SKU is edited on
 * its own row in the Markets section above; changing the default afterwards
 * leaves existing SKUs exactly as they are. Deleting an added value deletes all
 * of its SKUs, after a confirmation.
 *
 * The machine value of a value is fixed the moment it is added (slug of the
 * English label at that time): later label edits never rename the key, so no
 * existing SKU is orphaned.
 */
export function VarietyEditor({
  groups,
  onChange,
  disabled,
  suggestSku,
  skuCountFor,
}: {
  groups: VarietyGroupDraft[];
  onChange: (g: VarietyGroupDraft[]) => void;
  disabled?: boolean;
  /** Default SKU for a value label (the page knows the product's main SKU). */
  suggestSku: (valueLabel: string) => string;
  /** How many SKUs (all owners, all markets) belong to this value right now. */
  skuCountFor: (groupKey: string, valueKey: string) => number;
}) {
  const count = combinations(groups).length;
  const tooMany = count > MAX_COMBINATIONS;

  const patchGroup = (i: number, next: Partial<VarietyGroupDraft>): void =>
    onChange(groups.map((g, j) => (j === i ? { ...g, ...next } : g)));

  const patchValue = (i: number, vi: number, next: Partial<VarietyValueDraft>): void =>
    patchGroup(i, { values: groups[i].values.map((x, j) => (j === vi ? { ...x, ...next } : x)) });

  /** Default SKUs never repeat inside one variant — two values on one code is two SKUs fighting for one name. */
  const uniqueSku = (g: VarietyGroupDraft, vi: number, code: string): string => {
    const taken = new Set(
      g.values.filter((_, j) => j !== vi).map((v) => (v.sku ?? "").trim().toUpperCase()),
    );
    if (!taken.has(code.toUpperCase())) return code;
    for (let n = 2; n < 100; n++) {
      const c = `${code}-${n}`;
      if (!taken.has(c.toUpperCase())) return c;
    }
    return code;
  };

  const removeValue = async (i: number, vi: number): Promise<void> => {
    const g = groups[i];
    const v = g.values[vi];
    if (isApplied(v)) {
      const n = skuCountFor(g.key, v.v);
      const ok = await popup.confirm({
        type: "warning",
        title: `Delete “${v.label || v.v}”?`,
        message:
          n > 0
            ? `This deletes all ${n} SKU${n === 1 ? "" : "s"} of this value — for every owner in every market. SKUs that already sold stop being sold; their order history stays.`
            : "This value has no SKUs yet. It will be removed.",
        confirmText: "Delete",
        cancelText: "Cancel",
        showCancel: true,
      });
      if (!ok) return;
    }
    patchGroup(i, { values: g.values.filter((_, j) => j !== vi) });
  };

  const removeGroup = async (i: number): Promise<void> => {
    const g = groups[i];
    const applied = g.values.filter(isApplied);
    if (applied.length > 0) {
      const n = applied.reduce((a, v) => a + skuCountFor(g.key, v.v), 0);
      const ok = await popup.confirm({
        type: "warning",
        title: `Delete the “${g.label || g.key}” variant?`,
        message: `This deletes its ${applied.length} value${applied.length === 1 ? "" : "s"} and all ${n} SKU${n === 1 ? "" : "s"} that belong to them, for every owner. Order history stays.`,
        confirmText: "Delete",
        cancelText: "Cancel",
        showCancel: true,
      });
      if (!ok) return;
    }
    onChange(groups.filter((_, j) => j !== i));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--text-body)]">
          {groups.length === 0
            ? "No variants — this product has a single SKU per owner."
            : `${count} combination${count === 1 ? "" : "s"}`}
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() =>
            onChange([...groups, { key: "", label: "", labelAr: "", type: "chip", values: [] }])
          }
        >
          + Add variant
        </Button>
      </div>

      {tooMany && (
        <p role="status" className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-warning">
          {count} combinations exceeds the {MAX_COMBINATIONS} this form will generate — reduce the
          values or split the product.
        </p>
      )}

      {groups.map((g, i) => (
        <section key={i} className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
          <header className="flex flex-wrap items-end gap-2 border-b border-[var(--border)] p-3">
            <Cell label="Variant (EN)">
              <input
                className={fieldClass}
                value={g.label}
                disabled={disabled}
                placeholder="Color"
                onChange={(e) => patchGroup(i, { label: e.target.value, key: slugKey(e.target.value) })}
              />
            </Cell>
            <Cell label="Variant (AR)">
              <input
                className={fieldClass}
                dir="rtl"
                value={g.labelAr ?? ""}
                disabled={disabled}
                placeholder="اللون"
                onChange={(e) => patchGroup(i, { labelAr: e.target.value })}
              />
            </Cell>
            <span className="pb-2.5 font-mono text-[11px] text-[var(--text-muted)]" title="Made from the English label">
              key: {g.key || "—"}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="ms-auto"
              disabled={disabled}
              onClick={() => void removeGroup(i)}
            >
              Delete variant
            </Button>
          </header>

          <div className="p-3">
            {g.values.length > 0 && (
              <div className="mb-1 hidden grid-cols-[1fr_1fr_1fr_auto] gap-2 px-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)] sm:grid">
                <span>Value (EN)</span>
                <span>Value (AR)</span>
                <span>Default SKU</span>
                <span className="w-[5.5rem]" />
              </div>
            )}
            <ul className="flex flex-col gap-2">
              {g.values.map((v, vi) => {
                const applied = isApplied(v);
                return (
                  <li key={vi} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                    <input
                      aria-label="Value (EN)"
                      className={fieldClass}
                      value={v.label}
                      disabled={disabled}
                      placeholder="Black"
                      onChange={(e) => {
                        const label = e.target.value;
                        patchValue(i, vi, {
                          label,
                          // The key is fixed once the value is added; a draft follows the label.
                          ...(applied ? {} : { v: slugKey(label) }),
                          ...(!applied && !v.skuTouched && label.trim()
                            ? { sku: uniqueSku(g, vi, suggestSku(label)) }
                            : {}),
                        });
                      }}
                    />
                    <input
                      aria-label="Value (AR)"
                      className={fieldClass}
                      dir="rtl"
                      value={v.labelAr ?? ""}
                      disabled={disabled}
                      placeholder="أسود"
                      onChange={(e) => patchValue(i, vi, { labelAr: e.target.value })}
                    />
                    <input
                      aria-label="Default SKU"
                      className={`${fieldClass} font-mono text-xs`}
                      value={v.sku ?? ""}
                      disabled={disabled}
                      placeholder="auto"
                      title={applied ? "Used for new SKUs only — existing SKUs keep their codes" : undefined}
                      onChange={(e) => patchValue(i, vi, { sku: e.target.value, skuTouched: true })}
                    />
                    <div className="flex items-center gap-1.5">
                      {applied ? (
                        <span
                          title="Added — its SKUs are in the Markets section"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-success text-white"
                        >
                          <Check />
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label="Add this value — creates its SKUs"
                          title="Add this value — creates its SKUs"
                          disabled={disabled || !v.label.trim() || !v.v.trim()}
                          onClick={() =>
                            patchValue(i, vi, {
                              applied: true,
                              sku: uniqueSku(g, vi, (v.sku ?? "").trim() || suggestSku(v.label)),
                            })
                          }
                          className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border-2 border-success text-success transition hover:bg-success hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Check />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Delete value"
                        disabled={disabled}
                        onClick={() => void removeValue(i, vi)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-neutral-500 text-xs font-semibold text-white disabled:opacity-40"
                      >
                        ✕
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              disabled={disabled}
              onClick={() =>
                patchGroup(i, {
                  values: [...g.values, { v: "", label: "", labelAr: "", applied: false, sku: "" }],
                })
              }
            >
              + Add value
            </Button>
          </div>
        </section>
      ))}
    </div>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-[10rem] flex-1 flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">{label}</span>
      {children}
    </label>
  );
}
