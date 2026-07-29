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
 * The machine value and the label are separate fields on purpose. The value is
 * what the canonical key — and therefore the UNIQUE index, and therefore every
 * existing SKU — is built from, so renaming a label must stay free while
 * renaming a value is a real migration of the rows beneath it.
 */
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
              { key: "", label: "", type: "chip", values: [{ v: "", label: "" }] },
            ])
          }
        >
          + Add option group
        </Button>
      </div>

      {tooMany && (
        <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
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
            <label className="flex min-w-[9rem] flex-1 flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
                Key
              </span>
              <input
                className={fieldClass}
                value={g.key}
                disabled={disabled}
                placeholder="color"
                onChange={(e) => patch(i, { key: e.target.value })}
              />
            </label>
            <label className="flex min-w-[9rem] flex-1 flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
                Label
              </span>
              <input
                className={fieldClass}
                value={g.label}
                disabled={disabled}
                placeholder="Colour"
                onChange={(e) => patch(i, { label: e.target.value })}
              />
            </label>
            <label className="flex w-32 flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
                Renders as
              </span>
              <select
                className={fieldClass}
                value={g.type}
                disabled={disabled}
                onChange={(e) =>
                  patch(i, { type: e.target.value as VarietyGroupDraft["type"] })
                }
              >
                <option value="chip">Chip</option>
                <option value="swatch">Swatch</option>
                <option value="image">Image</option>
              </select>
            </label>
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
              <li key={vi} className="flex flex-wrap items-center gap-2">
                <input
                  className={`${fieldClass} w-32 flex-1`}
                  value={v.v}
                  disabled={disabled}
                  placeholder="black"
                  onChange={(e) =>
                    patch(i, {
                      values: g.values.map((x, j) =>
                        j === vi ? { ...x, v: e.target.value } : x,
                      ),
                    })
                  }
                />
                <input
                  className={`${fieldClass} w-32 flex-1`}
                  value={v.label}
                  disabled={disabled}
                  placeholder="Black"
                  onChange={(e) =>
                    patch(i, {
                      values: g.values.map((x, j) =>
                        j === vi ? { ...x, label: e.target.value } : x,
                      ),
                    })
                  }
                />
                {g.type === "swatch" && (
                  <input
                    type="color"
                    aria-label={`${v.label || v.v} colour`}
                    className="h-10 w-12 shrink-0 cursor-pointer rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]"
                    value={v.hex ?? "#111111"}
                    disabled={disabled}
                    onChange={(e) =>
                      patch(i, {
                        values: g.values.map((x, j) =>
                          j === vi ? { ...x, hex: e.target.value } : x,
                        ),
                      })
                    }
                  />
                )}
                <button
                  type="button"
                  disabled={disabled || g.values.length === 1}
                  onClick={() =>
                    patch(i, { values: g.values.filter((_, j) => j !== vi) })
                  }
                  className="h-9 rounded-[var(--radius-md)] bg-neutral-500 px-2.5 text-xs font-semibold text-white disabled:opacity-40"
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
            onClick={() => patch(i, { values: [...g.values, { v: "", label: "" }] })}
          >
            + Add value
          </Button>
        </div>
      ))}
    </div>
  );
}
