"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/form/Field";
import {
  combinations,
  MAX_COMBINATIONS,
  type VarietyGroupDraft,
} from "@/lib/product-varieties";

/**
 * What the product OFFERS — colour, size, anything else.
 *
 * This declares options; it never declares what can be bought. That is the SKU
 * step: 4 colours × 5 sizes is 20 declared combinations and may be 6 stocked
 * ones. Conflating the two is how a picker offers a selection that maps to no
 * row.
 *
 * A property is a KEY plus an EN and an AR label; each of its values is an EN
 * and an AR label. Nothing else — there is no render-type and no colour
 * picker, because the storefront decides how to draw a value, not the person
 * typing it.
 *
 * THE MACHINE VALUE IS DERIVED, NEVER TYPED. The canonical key — and therefore
 * the UNIQUE index, and therefore every existing SKU — is built from it, so it
 * is slugified from the English label rather than being a fourth box someone
 * can fill inconsistently.
 */

/** "Dark Blue" → "dark-blue". Stable, lowercase, ASCII-safe. */
function slugValue(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function VarietyEditor({
  groups,
  onChange,
  disabled,
}: {
  groups: VarietyGroupDraft[];
  onChange: (g: VarietyGroupDraft[]) => void;
  disabled?: boolean;
}) {
  const count = combinations(groups).length;
  const tooMany = count > MAX_COMBINATIONS;

  const patch = (i: number, next: Partial<VarietyGroupDraft>): void =>
    onChange(groups.map((g, j) => (j === i ? { ...g, ...next } : g)));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--text-body)]">
          {groups.length === 0
            ? "No options — this product will have a single SKU per market."
            : `${groups.length} option group${groups.length === 1 ? "" : "s"} · ${count} combination${count === 1 ? "" : "s"}`}
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() =>
            onChange([
              ...groups,
              {
                key: "",
                label: "",
                labelAr: "",
                // Kept only so the stored shape stays valid — never shown.
                type: "chip",
                values: [{ v: "", label: "", labelAr: "" }],
              },
            ])
          }
        >
          + Add option group
        </Button>
      </div>

      {/*
        A LIVE warning, not a validation result — it appears while the matrix is
        being built, before anything is submitted. Toned as a warning rather
        than an error so it does not read as a second error surface next to the
        red outline the form puts on this block when a save is actually
        refused. The same limit is enforced as a rule at submit.
      */}
      {tooMany && (
        <p
          role="status"
          className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-warning"
        >
          {count} combinations exceeds the {MAX_COMBINATIONS} this form will
          generate. That many SKUs is a data-entry problem, not a form problem —
          split the product or reduce the options.
        </p>
      )}

      {groups.map((g, i) => (
        <div
          key={i}
          className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-3"
        >
          <div className="flex flex-wrap items-end gap-2">
            <Cell label="Key">
              <input
                className={fieldClass}
                value={g.key}
                disabled={disabled}
                placeholder="color"
                onChange={(e) => patch(i, { key: e.target.value })}
              />
            </Cell>
            <Cell label="Key label (EN)">
              <input
                className={fieldClass}
                value={g.label}
                disabled={disabled}
                placeholder="Colour"
                onChange={(e) => patch(i, { label: e.target.value })}
              />
            </Cell>
            <Cell label="Key label (AR)">
              <input
                className={fieldClass}
                dir="rtl"
                value={g.labelAr ?? ""}
                disabled={disabled}
                placeholder="اللون"
                onChange={(e) => patch(i, { labelAr: e.target.value })}
              />
            </Cell>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => onChange(groups.filter((_, j) => j !== i))}
            >
              Remove
            </Button>
          </div>

          <ul className="mt-3 flex flex-col gap-2">
            {g.values.map((v, vi) => (
              <li key={vi} className="flex flex-wrap items-end gap-2">
                <Cell label="Value (EN)">
                  <input
                    className={fieldClass}
                    value={v.label}
                    disabled={disabled}
                    placeholder="Black"
                    onChange={(e) =>
                      patch(i, {
                        values: g.values.map((x, j) =>
                          j === vi
                            ? {
                                ...x,
                                label: e.target.value,
                                v: slugValue(e.target.value),
                              }
                            : x,
                        ),
                      })
                    }
                  />
                </Cell>
                <Cell label="Value (AR)">
                  <input
                    className={fieldClass}
                    dir="rtl"
                    value={v.labelAr ?? ""}
                    disabled={disabled}
                    placeholder="أسود"
                    onChange={(e) =>
                      patch(i, {
                        values: g.values.map((x, j) =>
                          j === vi ? { ...x, labelAr: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </Cell>
                <button
                  type="button"
                  aria-label="Remove value"
                  disabled={disabled || g.values.length === 1}
                  onClick={() =>
                    patch(i, { values: g.values.filter((_, j) => j !== vi) })
                  }
                  className="h-10 rounded-[var(--radius-md)] bg-neutral-500 px-2.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>

          <Button
            size="sm"
            variant="ghost"
            className="mt-2"
            disabled={disabled}
            onClick={() =>
              patch(i, { values: [...g.values, { v: "", label: "", labelAr: "" }] })
            }
          >
            + Add value
          </Button>
        </div>
      ))}
    </div>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-[9rem] flex-1 flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
      </span>
      {children}
    </label>
  );
}
