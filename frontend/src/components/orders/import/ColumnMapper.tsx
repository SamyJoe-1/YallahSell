"use client";

import * as React from "react";
import { Select } from "@/components/ui/Select";
import { useI18n } from "@/lib/i18n";
import { Field } from "@/components/orders/ui";
import type { ImportColumn } from "@/lib/api/order-intake";
import type { ColumnMap } from "./auto-map";

/**
 * Step 4 — match the operator's columns to ours.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE SAMPLE VALUE IS THE FEATURE
 * ═════════════════════════════════════════════════════════════════════════════
 * Every select shows the FIRST REAL VALUE from the column it currently points
 * at. That one line does more than the label, the hint and the auto-match
 * badge put together: an operator confirming that "Mobile" reads `0501234567`
 * and not `Riyadh` needs no understanding of the mapping model at all — they
 * are just reading their own data back. It is also the only thing that catches
 * a sheet whose headings lie, which is most of them.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ ONE FLAT LIST — REQUIRED IS A RED ASTERISK, NOTHING MORE
 * ═════════════════════════════════════════════════════════════════════════════
 * Every field in one grid, in field order. Required ones carry the `*` that
 * `Field` already draws; the blocking count lives in the warning banner on the
 * step above, not in a section header here. No "Required"/"Optional" groups and
 * no "auto-matched" badge — both were scaffolding the operator has to read past
 * to get to the one thing that matters, the sample value.
 */
export function ColumnMapper({
  fields,
  headers,
  sample,
  value,
  onChange,
}: {
  fields: ImportColumn[];
  /** The operator's own first row, verbatim. */
  headers: string[];
  /** First non-empty value per column index — the reassurance line. */
  sample: string[];
  value: ColumnMap;
  onChange: (next: ColumnMap) => void;
}) {
  const { t } = useI18n();

  const options = React.useMemo(
    () =>
      headers.map((h, i) => ({
        value: String(i),
        // A blank heading is legal in a spreadsheet and unusable as a label —
        // fall back to the column letter the operator sees in their own gutter.
        label: h.trim() || `${columnLetter(i)} (unnamed)`,
      })),
    [headers],
  );

  /** One header feeds one field — see auto-map.ts. */
  const takenBy = React.useMemo(() => {
    const m = new Map<number, string>();
    for (const [key, index] of Object.entries(value)) {
      if (index !== null) m.set(index, key);
    }
    return m;
  }, [value]);

  const set = (key: string, index: number | null): void => {
    const next: ColumnMap = { ...value };
    // Claiming a column releases it from whoever held it. Silently allowing two
    // fields to read one column is how Quantity and COD Amount both end up on
    // "Total" and every order is priced at its quantity.
    if (index !== null) {
      for (const k of Object.keys(next)) if (next[k] === index) next[k] = null;
    }
    next[key] = index;
    onChange(next);
  };

  const render = (field: ImportColumn): React.ReactNode => {
    const index = value[field.key];
    const preview = index !== null ? sample[index] : undefined;

    return (
      <div key={field.key} className="min-w-0">
        <Field label={field.label} required={field.required}>
          <Select
            isClearable
            placeholder={t("intake.mapNone")}
            value={options.find((o) => o.value === String(index)) ?? null}
            onChange={(o) => set(field.key, o ? Number(o.value) : null)}
            options={options}
            // Columns already claimed elsewhere stay in the list but read as
            // taken — hiding them would make "where did my column go?" a
            // support question.
            formatOptionLabel={(o) => {
              const owner = takenBy.get(Number(o.value));
              const mine = owner === field.key;
              return (
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate">{o.label}</span>
                  {owner && !mine && (
                    <span className="shrink-0 text-[10px] text-[var(--text-faint)]">
                      {fields.find((f) => f.key === owner)?.label}
                    </span>
                  )}
                </span>
              );
            }}
          />
        </Field>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {preview ? (
            <span className="min-w-0 truncate text-[11px] text-[var(--text-muted)]">
              {t("intake.sample")}: <span className="font-mono">{preview}</span>
            </span>
          ) : (
            <span className="text-[11px] text-[var(--text-faint)]">
              {field.hint}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map(render)}
    </div>
  );
}

/** 0 → A, 25 → Z, 26 → AA. The reference the operator's own gutter shows. */
function columnLetter(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}
