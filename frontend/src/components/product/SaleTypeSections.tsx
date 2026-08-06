"use client";

import * as React from "react";

/**
 * SKU groups, split by who owns the stock.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE RULE: ONE CARD SHAPE, ONE DIFFERENCE
 * ─────────────────────────────────────────────────────────────────────────────
 * The wholesale group is the drop-shipping group CLONED. Same card, same header
 * layout, same columns, same order. Exactly one thing differs, and it is the
 * thing that actually differs in the business:
 *
 *     WHO OWNS THESE UNITS.
 *
 * So both headers carry an OWNER, always, in the same slot: "Platform" for
 * drop-shipping, the merchant's name for wholesale. Not a merchant strip bolted
 * onto one of them — that made the two read as different kinds of object and
 * left the drop-shipping table looking like it was missing something.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE HEADER SAYS "2 SKUs" AND NOT "2"
 * ─────────────────────────────────────────────────────────────────────────────
 * A bare number in a pill next to a title is read as an index, a step number, or
 * decoration. The word is three characters wider and removes the question
 * entirely. Same reason the type is a filled badge rather than bold text: on a
 * page with two near-identical tables, the label telling them apart has to be
 * the loudest thing in the row, not the same weight as everything around it.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SINGLE-TYPE PRODUCTS ARE UNTOUCHED
 * ─────────────────────────────────────────────────────────────────────────────
 * `split={false}` renders the children bare — no card, no header, no badge.
 * A product that only sells one way gains nothing from a heading over its only
 * table, and every such product would suddenly look like it was missing half
 * its content.
 */

export type SaleType = "dropshipping" | "wholesale";

export const SALE_TYPE_LABEL: Record<SaleType, string> = {
  dropshipping: "Drop-shipping",
  wholesale: "Wholesale",
};

/**
 * Decide the sections to render from what is actually present.
 *
 * Driven by THE ROWS, not by the product's flags: a product can be flagged
 * "both" while holding only drop-shipping SKUs, and an empty "Wholesale" table
 * in that case is the same noise the single-type rule exists to avoid. Order is
 * fixed — drop-shipping first — so the page never reshuffles itself.
 */
export function splitBySaleType<T extends { saleType: SaleType }>(
  rows: T[],
): Array<{ saleType: SaleType; rows: T[] }> {
  const dropshipping = rows.filter((r) => r.saleType === "dropshipping");
  const wholesale = rows.filter((r) => r.saleType === "wholesale");
  const sections: Array<{ saleType: SaleType; rows: T[] }> = [];
  if (dropshipping.length > 0) sections.push({ saleType: "dropshipping", rows: dropshipping });
  if (wholesale.length > 0) sections.push({ saleType: "wholesale", rows: wholesale });
  return sections;
}

/** The type badge. Loud on purpose — it is what tells two identical tables apart. */
export function SaleTypeBadge({ saleType }: { saleType: SaleType }) {
  const wholesale = saleType === "wholesale";
  return (
    <span
      className={[
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-1",
        "text-[11px] font-bold uppercase tracking-wide",
        wholesale
          ? "bg-warning text-[#1b1200]"
          : "bg-[var(--color-primary)] text-white",
      ].join(" ")}
    >
      {SALE_TYPE_LABEL[saleType]}
    </span>
  );
}

/**
 * One SKU group: header + whatever table the caller renders.
 *
 * `owner` is REQUIRED, for both types. See the file docblock — it is the single
 * axis the two groups differ on, so it cannot be optional on one of them.
 */
export function SkuGroupCard({
  saleType,
  owner,
  skuCount,
  split,
  actions,
  children,
}: {
  saleType: SaleType;
  /** "Platform" for drop-shipping, the merchant's name for wholesale. */
  owner: React.ReactNode;
  skuCount: number;
  /** False ⇒ render `children` bare, exactly as a single-type product always did. */
  split: boolean;
  /** Right-aligned controls (e.g. Remove). Omitted on drop-shipping. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!split) return <>{children}</>;

  const wholesale = saleType === "wholesale";
  return (
    <section
      className={[
        "overflow-hidden rounded-[var(--radius-lg)] border",
        // A tint, not just a border colour: two outlined cards stacked read as
        // one continuous table at a glance, which is the exact confusion the
        // split exists to prevent.
        wholesale
          ? "border-warning/40 bg-warning/[0.04]"
          : "border-[var(--color-primary)]/40 bg-[var(--color-primary)]/[0.04]",
      ].join(" ")}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] px-3 py-2.5">
        <SaleTypeBadge saleType={saleType} />
        <span className="flex items-baseline gap-1.5 text-sm">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Owner
          </span>
          <span className="font-medium text-[var(--text-strong)]">{owner}</span>
        </span>
        {/* Spelled out — a lone "2" in a pill reads as a step number. */}
        <span className="text-xs font-semibold text-[var(--text-body)]">
          {skuCount} {skuCount === 1 ? "SKU" : "SKUs"}
        </span>
        {actions && <span className="ms-auto flex items-center gap-2">{actions}</span>}
      </header>
      {children}
    </section>
  );
}

/** "Owner" value for a drop-shipping group. One string, one place. */
export const PLATFORM_OWNER = "Platform";
