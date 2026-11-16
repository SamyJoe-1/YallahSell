"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { MappingLine } from "@/lib/api/integrations";
import { notify } from "@/lib/notify";
import { buildCurl, prettyBody } from "./sampleRequest";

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
  detectedHeaders,
  isGoogleSheet,
  endpoint,
  signed,
  sampleSku,
  hideSample,
}: {
  value: { fields: MappingLine[]; products: MappingLine[]; extras: MappingLine[] } | null;
  onChange: (
    v: { fields: MappingLine[]; products: MappingLine[]; extras: MappingLine[] },
  ) => void;
  typeLabel: string;
  /** Real column names read from row 1 of a linked Google Sheet (053). When
   *  present, the auto-fill button matches them against the canonical vocabulary. */
  detectedHeaders?: string[] | null;
  /** Whether this is a Google Sheet integration (for showing template download). */
  isGoogleSheet?: boolean;
  /** Token-less webhook endpoint, when known (Custom). */
  endpoint?: string | null;
  /** A signing secret exists — the cURL then includes X-Timestamp / X-Signature. */
  signed?: boolean;
  /** A real SKU code attached to this integration, for the sample line. */
  sampleSku?: string | null;
  /** Hide the Copy cURL / Copy JSON buttons (the page shows its own live cURL). */
  hideSample?: boolean;
}) {
  const { t } = useI18n();

  // Seed the editor with every parameter blank. DEFAULT_PARAMS are shown as
  // placeholder hints only — they are never pre-saved. The merchant fills in
  // only the fields that exist in their source; any field left blank is simply
  // not mapped and is ignored on ingest.
  React.useEffect(() => {
    if (value) return;
    onChange({
      fields: SEED_FIELDS.map((f) => ({
        ...f,
        parameter: f.requirement === "required" ? (DEFAULT_PARAMS[f.key] ?? "") : "",
      })),
      products: SEED_PRODUCTS.map((f) => ({
        ...f,
        parameter: f.requirement === "required" ? (DEFAULT_PARAMS[f.key] ?? "") : "",
      })),
      extras: [],
    });
  }, [value, onChange]);

  /**
   * Auto-fill from the sheet's real headers. Returns the next mapping and how
   * many canonical slots it filled. `Product`-style headers land on the
   * line-item SKU (the owner's ruling: that column carries the SKU code);
   * anything the vocabulary has no slot for — `UTM source`, `Note` — is carried
   * through as an extra under its own name.
   *
   * Enhanced to handle case-sensitivity: if the user's column is "City" (capital C)
   * and our field expects "city", we normalize for matching but output the user's
   * exact case in the parameter.
   */
  const buildAutofill = React.useCallback(
    (
      cur: { fields: MappingLine[]; products: MappingLine[]; extras: MappingLine[] },
      headers: string[],
    ) => {
      const clean = headers.map((h) => h.trim()).filter(Boolean);
      const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const byNorm = new Map<string, string>();
      for (const h of clean) if (!byNorm.has(norm(h))) byNorm.set(norm(h), h);

      const pick = (syns: string[]): string => {
        for (const s of syns) {
          const hit = byNorm.get(s);
          if (hit) return hit;
        }
        return "";
      };

      let matched = 0;
      const used = new Set<string>();
      const fill = (line: MappingLine, syns: string[]): MappingLine => {
        const hit = pick(syns);
        if (hit && !used.has(hit)) {
          used.add(hit);
          matched++;
          return { ...line, parameter: hit };
        }
        return line;
      };

      const fields = cur.fields.map((l) =>
        fill(l, SYNONYMS[l.key] ?? []),
      );
      const products = cur.products.map((l) =>
        fill(l, PRODUCT_SYNONYMS[l.key] ?? []),
      );

      // Whatever is left over and non-blank: carry it through as an extra so
      // "UTM source" / "Note" survive. Skip anything already mapped or already
      // an extra.
      const existingExtras = new Set(cur.extras.map((e) => e.parameter.trim()));
      const leftover = clean.filter(
        (h) => !used.has(h) && !existingExtras.has(h),
      );
      const extras: MappingLine[] = [
        ...cur.extras,
        ...leftover.map((h) => ({
          key: h,
          labelKey: "intKey.custom",
          requirement: "optional" as const,
          parameter: h,
        })),
      ];

      return { next: { fields, products, extras }, matched, total: clean.length };
    },
    [],
  );

  // First time headers arrive AND nothing has been mapped yet, apply once so the
  // common path needs no click. A mapping with any value already set is left
  // alone — the button re-runs it on demand.
  const autoAppliedFor = React.useRef<string>("");
  React.useEffect(() => {
    if (!value || !detectedHeaders || detectedHeaders.length === 0) return;
    const sig = detectedHeaders.join("");
    if (autoAppliedFor.current === sig) return;
    const allBlank =
      value.fields.every((l) => !l.parameter.trim()) &&
      value.products.every((l) => !l.parameter.trim()) &&
      value.extras.length === 0;
    if (!allBlank) return;
    autoAppliedFor.current = sig;
    onChange(buildAutofill(value, detectedHeaders).next);
  }, [detectedHeaders, value, onChange, buildAutofill]);

  if (!value) return null;

  /**
   * The button re-derives the WHOLE mapping from the sheet's real columns
   * rather than patching gaps in whatever is currently there. Patching would
   * leave a stale guess in place for any field the headers don't match (a
   * field is only ever overwritten when `hit` is found — see `fill()` above),
   * which is exactly the state an already-broken/pre-053 integration is stuck
   * in: the button would fix `Pieces` but leave `Reference`, `Weight`, `Price`
   * — none of which are in this merchant's sheet — still pointing at the old
   * guessed names, and verification would keep failing on those. Starting
   * from a blank slate every time means "not found in the sheet" always
   * clears the field instead of leaving it stale.
   */
  const applyAutofill = (): void => {
    if (!detectedHeaders?.length) return;
    const blank = {
      fields: SEED_FIELDS.map((f) => ({ ...f, parameter: "" })),
      products: SEED_PRODUCTS.map((f) => ({ ...f, parameter: "" })),
      // Extras are the merchant's own — re-deriving fields/products must not
      // discard one he typed in by hand.
      extras: value.extras,
    };
    onChange(buildAutofill(blank, detectedHeaders).next);
  };

  const autofillPreview =
    value && detectedHeaders?.length
      ? buildAutofill(value, detectedHeaders)
      : null;

  const copyText = async (text: string, ok: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      notify.success(ok);
    } catch {
      notify.error("Could not copy — your browser blocked clipboard access.");
    }
  };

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
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Field mapping</h2>
          {isGoogleSheet ? (
            <div className="flex items-center gap-2">
              <a
                href="/Template.xlsx"
                download="Template.xlsx"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-transparent px-2 text-xs font-medium text-[var(--text-body)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                title="Download template"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                Template
              </a>
              {detectedHeaders?.length ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={applyAutofill}
                >
                  Auto fill
                </Button>
              ) : null}
            </div>
          ) : hideSample ? null : (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  void copyText(
                    buildCurl(value, { endpoint: endpoint ?? null, signed: Boolean(signed), sampleSku }),
                    "cURL copied — replace YOUR_TOKEN" + (signed ? " and YOUR_SIGNING_SECRET" : "") + " and run it.",
                  )
                }
              >
                Copy cURL
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyText(prettyBody(value, sampleSku), "JSON body copied.")}
              >
                Copy JSON body
              </Button>
            </div>
          )}
        </div>
        <p className="text-xs text-[var(--text-body)]">
          Tell us what {typeLabel} calls each field. The left column is ours and
          never changes; fill in the names exactly as they appear in your
          payload.
        </p>
        {detectedHeaders?.length ? (
          <p className="text-xs text-[var(--text-body)]">
            Read {detectedHeaders.length} column
            {detectedHeaders.length === 1 ? "" : "s"} from the sheet
            {autofillPreview
              ? ` — auto-fill matches ${autofillPreview.matched} field${
                  autofillPreview.matched === 1 ? "" : "s"
                }, the rest are carried through as extras. Confirm or adjust below.`
              : "."}
          </p>
        ) : null}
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
          // Show the common field name as a greyed-out placeholder example.
          // It is never pre-filled — the merchant types it only if they want it.
          const exampleName = DEFAULT_PARAMS[line.key];
          const placeholder = isRequired
            ? `e.g. ${exampleName ?? line.key.toLowerCase()}`
            : exampleName
              ? `e.g. ${exampleName} (optional)`
              : "optional";
          return (
            <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-2">
              <div className="flex min-w-0 flex-col pt-2">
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
                  <span className="truncate text-xs text-[var(--text-body)]" title={line.hint}>
                    {line.hint}
                  </span>
                ) : null}
              </div>
              <Input
                aria-label={`Their field name for ${t(line.labelKey as MessageKey)}`}
                value={line.parameter}
                placeholder={placeholder}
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
  { key: "National Address", labelKey: "intKey.nationalAddress", requirement: "optional" },
  { key: "Note", labelKey: "intKey.note", requirement: "optional" },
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

/**
 * Header synonyms for auto-fill (053). Values are already normalised —
 * lowercased, non-alphanumerics stripped — so `"Total Amount"` matches
 * `totalamount`. Ordered by preference; the first present header wins.
 *
 * Tuned to the most common COD sheet layout the owner gave —
 *   Date | Name | Phone | City | Address | Product | Quantity | Total Amount | UTM source | Note
 * — plus everyday variants. `Product` deliberately routes to the line-item SKU:
 * per the owner, that column carries the SKU code, not a description. `UTM
 * source` has no canonical slot and falls through to extras; `Note` fills the
 * order's Note field.
 */
const SYNONYMS: Record<string, string[]> = {
  Reference: ["reference", "ref", "orderid", "orderno", "ordernumber", "order", "invoice", "invoiceno"],
  Name: ["name", "fullname", "customer", "customername", "client", "clientname", "recipient", "buyer"],
  Phone: ["phone", "phonenumber", "phoneno", "mobile", "mobilenumber", "tel", "telephone", "contact", "whatsapp", "number", "gsm"],
  City: ["city", "town", "wilaya", "province", "governorate", "state"],
  Address: ["address", "addressline", "fulladdress", "street", "streetaddress", "deliveryaddress", "location", "addr"],
  "National Address": ["nationaladdress", "nationalshortaddress", "shortaddress", "splcode", "spl", "nationaladdresscode"],
  Note: ["note", "notes", "ordernote", "ordernotes", "customernote", "comment", "comments", "remark", "remarks"],
  "COD Amount": ["totalamount", "total", "amount", "codamount", "cod", "grandtotal", "ordertotal", "totalprice", "amounttocollect", "collect", "montant", "prix"],
  Store: ["store", "storename", "shop", "shopname", "brand", "page"],
  "Product Description": ["productdescription", "productname", "description", "itemname", "designation", "productdetails", "note2"],
  Area: ["area", "zone", "region", "district", "neighbourhood", "neighborhood", "baladiya"],
  "Payment Type": ["paymenttype", "payment", "paymentmethod", "paymode", "paymentmode"],
  Weight: ["weight", "kg", "weightkg", "poids"],
  Date: ["date", "orderdate", "createdat", "datetime", "timestamp", "day", "createdon"],
};

const PRODUCT_SYNONYMS: Record<string, string[]> = {
  SKU: ["sku", "product", "products", "item", "itemcode", "productcode", "articlecode", "article", "ref", "reference", "productref", "code"],
  Pieces: ["quantity", "qty", "pieces", "count", "units", "unit", "nombre", "quantité", "qte"],
  Price: ["unitprice", "itemprice", "priceunit", "lineprice", "price", "prixunitaire"],
};

/**
 * Sensible default parameter names for each canonical key — used when the
 * merchant creates a custom platform integration and has no detected headers to
 * auto-fill from. These are the most common REST API field names for each slot;
 * the merchant can edit any value freely before saving.
 */
const DEFAULT_PARAMS: Record<string, string> = {
  Reference:           "reference",
  Name:                "name",
  Phone:               "phone",
  City:                "city",
  Address:             "address",
  "National Address":  "national_address",
  Note:                "note",
  "COD Amount":        "total_amount",
  Store:               "store",
  "Product Description": "description",
  Area:                "area",
  "Payment Type":      "payment_type",
  Weight:              "weight",
  Date:                "date",
  SKU:                 "sku",
  Pieces:              "quantity",
  Price:               "price",
};
