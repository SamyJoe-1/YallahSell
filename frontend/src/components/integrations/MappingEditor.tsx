"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { MappingLine } from "@/lib/api/integrations";

/**
 * The field mapping editor — OUR key on the left, THEIR field name on the right.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THIS SCREEN IS ACTUALLY FOR
 * ─────────────────────────────────────────────────────────────────────────────
 * The merchant runs his own platform. His payload calls the product field
 * whatever he calls it — `my_fuckin_product`, `item_code`, `sku2`. We do not ask
 * him to rename anything; we record the translation and apply it on the way in.
 *
 * So the left column is FIXED (our canonical vocabulary) and the right column is
 * his. That direction is deliberate and matches how the document is stored: the
 * webhook inverts it once per request. Reversing the columns would look equally
 * sensible and quietly produce a document the ingest path reads backwards.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE LEFT COLUMN IS NOT EDITABLE
 * ─────────────────────────────────────────────────────────────────────────────
 * Those keys are validated server-side against a closed list
 * (`integration-keys.ts`) and are the literal keys inside documents the old
 * Laravel app already wrote. A free-text left column would let a typo through
 * that stores fine and reads `null` forever — the exact failure the closed
 * vocabulary exists to prevent.
 *
 * EXTRAS are the escape hatch, and they are honest about being one: both halves
 * are his, they land in the lead's `other` bag under his own naming, and they
 * are refused if they collide with a canonical key.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * PRODUCTS ARE A SEPARATE GROUP
 * ─────────────────────────────────────────────────────────────────────────────
 * The payload carries an ARRAY of line items, each with its own sub-keys, so
 * those mappings apply per item rather than to the envelope. Rendering them in
 * one flat list would invite mapping a top-level `qty` to a line's quantity.
 */
export function MappingEditor({
  value,
  onChange,
  typeLabel,
}: {
  value: { fields: MappingLine[]; products: MappingLine[]; extras: MappingLine[] } | null;
  onChange: (
    v: { fields: MappingLine[]; products: MappingLine[]; extras: MappingLine[] },
  ) => void;
  typeLabel: string;
}) {
  const { t } = useI18n();

  /**
   * Seed the editor when creating.
   *
   * The vocabulary is duplicated here rather than fetched because it is a FORM
   * LAYOUT, and a form that cannot render until a round trip returns is a blank
   * screen for no reason. The server still validates every key against its own
   * registry on save, so this copy can only ever be a rendering concern — a
   * stale entry here produces a validation error, never a bad document.
   */
  React.useEffect(() => {
    if (value) return;
    onChange({
      fields: SEED_FIELDS.map((f) => ({ ...f, parameter: "" })),
      products: SEED_PRODUCTS.map((f) => ({ ...f, parameter: "" })),
      extras: [],
    });
  }, [value, onChange]);

  if (!value) return null;

  const setLine = (
    group: "fields" | "products" | "extras",
    index: number,
    patch: Partial<MappingLine>,
  ): void => {
    const next = { ...value, [group]: value[group].map((l, i) => (i === index ? { ...l, ...patch } : l)) };
    onChange(next);
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-[var(--border)] p-4">
      <header>
        <h2 className="text-sm font-semibold">Field mapping</h2>
        <p className="mt-1 text-xs text-[var(--text-body)]">
          Tell us what {typeLabel} calls each field. The left column is ours and
          never changes; fill in the names exactly as they appear in your
          payload.
        </p>
      </header>

      <Rows
        title="Order fields"
        lines={value.fields}
        onEdit={(i, p) => setLine("fields", i, p)}
        t={t}
      />

      <Rows
        title="Product line fields"
        subtitle="Repeated once per product in the order."
        lines={value.products}
        onEdit={(i, p) => setLine("products", i, p)}
        t={t}
      />

      <div>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Extra fields
          </h3>
          <Button
            size="sm"
            variant="outline"
            type="button"
            onClick={() =>
              onChange({
                ...value,
                extras: [
                  ...value.extras,
                  { key: "", labelKey: "intKey.custom", requirement: "optional", parameter: "" },
                ],
              })
            }
          >
            Add field
          </Button>
        </div>
        <p className="mt-1 text-xs text-[var(--text-body)]">
          Anything else you want carried through. Both the name and the field are
          yours — they are stored with the lead as-is.
        </p>

        {value.extras.length === 0 ? null : (
          <div className="mt-2 flex flex-col gap-2">
            {value.extras.map((line, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <Input
                  aria-label="Your label"
                  value={line.key}
                  placeholder="Gift note"
                  onChange={(e) => setLine("extras", i, { key: e.target.value })}
                />
                <Input
                  aria-label="Your field name"
                  value={line.parameter}
                  placeholder="gift_note"
                  onChange={(e) => setLine("extras", i, { parameter: e.target.value })}
                />
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() =>
                    onChange({ ...value, extras: value.extras.filter((_, j) => j !== i) })
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Rows({
  title,
  subtitle,
  lines,
  onEdit,
  t,
}: {
  title: string;
  subtitle?: string;
  lines: MappingLine[];
  onEdit: (index: number, patch: Partial<MappingLine>) => void;
  t: (k: MessageKey) => string;
}) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {title}
      </h3>
      {subtitle ? (
        <p className="mt-1 text-xs text-[var(--text-body)]">{subtitle}</p>
      ) : null}
      <div className="mt-2 flex flex-col gap-2">
        {lines.map((line, i) => {
          const isRequired = line.requirement === "required";
          return (
            <div key={line.key} className="grid grid-cols-[1fr_1fr] items-start gap-2">
              <div className="flex flex-col pt-2">
                <span className="text-sm">
                  {t(line.labelKey as MessageKey)}
                  {isRequired ? (
                    <span className="text-danger" aria-label="required">
                      {" "}
                      *
                    </span>
                  ) : null}
                </span>
                {line.hint ? (
                  <span className="text-xs text-[var(--text-body)]">{line.hint}</span>
                ) : null}
              </div>
              <Input
                aria-label={`Their field name for ${t(line.labelKey as MessageKey)}`}
                value={line.parameter}
                placeholder={isRequired ? "required" : "optional"}
                onChange={(e) => onEdit(i, { parameter: e.target.value })}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * MIRRORS backend/src/integrations/integration-keys.ts.
 *
 * The `key` strings are FROZEN — they are the literal keys inside stored
 * documents, including ones written by the old Laravel app. `labelKey` is the
 * i18n key and may be renamed freely; `key` may not.
 */
const SEED_FIELDS: Array<Omit<MappingLine, "parameter">> = [
  { key: "Reference", labelKey: "intKey.reference", requirement: "optional", hint: "Their order id, echoed back on every report." },
  { key: "Name", labelKey: "intKey.name", requirement: "required" },
  { key: "Phone", labelKey: "intKey.phone", requirement: "required", hint: "A COD lead with no phone number cannot be called, and is rejected." },
  { key: "City", labelKey: "intKey.city", requirement: "required" },
  { key: "Address", labelKey: "intKey.address", requirement: "required" },
  { key: "COD Amount", labelKey: "intKey.codAmount", requirement: "required", hint: "What the courier collects at the door." },
  { key: "Store", labelKey: "intKey.store", requirement: "optional" },
  { key: "Product Description", labelKey: "intKey.productDescription", requirement: "optional" },
  { key: "Area", labelKey: "intKey.area", requirement: "optional" },
  { key: "Payment Type", labelKey: "intKey.paymentType", requirement: "optional" },
  { key: "Weight", labelKey: "intKey.weight", requirement: "optional" },
  { key: "Date", labelKey: "intKey.date", requirement: "optional" },
];

const SEED_PRODUCTS: Array<Omit<MappingLine, "parameter">> = [
  { key: "SKU", labelKey: "intKey.sku", requirement: "required", hint: "Must match a SKU from the products attached below." },
  { key: "Pieces", labelKey: "intKey.pieces", requirement: "required" },
  { key: "Price", labelKey: "intKey.price", requirement: "optional", hint: "Left blank, we use the SKU trader price." },
];
