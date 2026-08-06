"use client";

import * as React from "react";

/**
 * SPLIT BY SALE TYPE — but only when there is something to split.
 *
 * The rule, from the owner, and it is a rule about restraint as much as about
 * structure:
 *
 *   • Product sells ONE way  → render exactly what was rendered before. No
 *                              heading, no wrapper, no visual change at all.
 *   • Product sells BOTH     → two sections, each with a title saying which
 *                              stock it is.
 *
 * The second case is not cosmetic. Drop-shipping units are the platform's and
 * wholesale units are a merchant's; stacked in one table they read as a single
 * running total, and the first time someone acts on that total they are moving
 * somebody else's goods. A heading is the cheapest possible fix for that, and
 * the only place the two can safely appear together.
 *
 * The first case is equally deliberate: a product that is only drop-shipping
 * gains nothing from a "Drop-shipping" heading over its only table — it is
 * noise that makes every single-type product look like it is missing half its
 * content.
 */

export type SaleType = "dropshipping" | "wholesale";

export const SALE_TYPE_TITLE: Record<SaleType, string> = {
  dropshipping: "Drop-shipping stock",
  wholesale: "Wholesale stock",
};

const SALE_TYPE_NOTE: Record<SaleType, string> = {
  dropshipping: "The platform's own units — what the marketplace sells.",
  wholesale: "Merchants' own units, held against this product.",
};

/**
 * Decide the sections to render from what is actually present.
 *
 * Driven by THE ROWS, not by the product's flags. A product can be flagged
 * "both" while holding only drop-shipping SKUs, and showing an empty
 * "Wholesale stock" table in that case is the same noise the single-type rule
 * exists to avoid. Order is fixed — drop-shipping first — so the page does not
 * reshuffle itself as rows are added.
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

/**
 * Wraps one section's content with a heading — or with nothing at all.
 *
 * `split` is passed in rather than inferred here so every caller makes the same
 * decision from the same fact (`sections.length > 1`) and a page cannot end up
 * headed on one tab and unheaded on the next.
 */
export function SaleTypeSection({
  saleType,
  split,
  count,
  children,
}: {
  saleType: SaleType;
  /** False ⇒ render `children` bare, exactly as before this component existed. */
  split: boolean;
  /** Row count for the heading's badge. Omit to hide it. */
  count?: number;
  children: React.ReactNode;
}) {
  if (!split) return <>{children}</>;

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-strong)]">
          {SALE_TYPE_TITLE[saleType]}
        </h3>
        {count !== undefined && (
          <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-body)]">
            {count}
          </span>
        )}
        <span className="text-[11px] text-[var(--text-muted)]">
          {SALE_TYPE_NOTE[saleType]}
        </span>
      </div>
      {children}
    </section>
  );
}

/**
 * The inline mark on a single row.
 *
 * Used where rows of both types share one table (the wizard's per-market grid,
 * where splitting into two tables per market would be four tables on screen for
 * a two-market product). A badge on the row is the compromise: the type is
 * still never inferred, it is just carried per row instead of per table.
 */
export function SaleTypeBadge({
  saleType,
  merchantName,
}: {
  saleType: SaleType;
  merchantName?: string;
}) {
  const wholesale = saleType === "wholesale";
  return (
    <span
      title={
        wholesale
          ? `Wholesale — ${merchantName ?? "merchant not set"}`
          : "The platform's own stock"
      }
      className={[
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5",
        "text-[10px] font-semibold uppercase tracking-wide",
        wholesale
          ? "bg-warning/15 text-warning"
          : "bg-[var(--surface-muted)] text-[var(--text-body)]",
      ].join(" ")}
    >
      {wholesale ? "Wholesale" : "Drop-shipping"}
      {wholesale && merchantName && (
        <span className="font-normal normal-case opacity-80">· {merchantName}</span>
      )}
    </span>
  );
}
