"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { formatMoney, type CountryOffer, type ProductSku } from "@/lib/catalog";
import { InfoTip } from "./InfoTip";

/**
 * Cost breakdown.
 *
 * REBUILT FOR HIERARCHY. The previous version gave the two inputs and the
 * headline nearly the same weight on a light ground, so nothing led: three
 * similar figures in three similar boxes, and the number the page exists to
 * deliver had to be hunted for.
 *
 * The rules now:
 *   1. ONE dominant figure. Cost to Door is ~2.5x the size of anything near it,
 *      on a solid brand ground, with a hairline accent rule above it. It is the
 *      first thing the eye lands on and nothing competes.
 *   2. The inputs are SUBORDINATE and read as arithmetic — label, value, and a
 *      literal "+" between them — so the headline is visibly their sum instead
 *      of a fourth unrelated number.
 *   3. Real contrast in light mode. Muted text is --text-body (4.9:1), not
 *      --text-faint (2.9:1), and every surface change is carried by a border as
 *      well as a fill, so the panel still has structure on a white screen.
 *   4. The suggested range is the only accent-coloured figure. Reserving one
 *      colour for one meaning is what makes it mean anything.
 *
 * Every value arrives pre-computed as a decimal string. Nothing here adds two
 * money values in JavaScript.
 *
 * WHOLE UNITS ONLY. Every figure on this panel is rounded to the unit. These
 * are planning numbers a seller eyeballs against an ad budget, and ".20" on a
 * five-digit figure is pure visual noise — worse, it makes the suggested
 * selling price read like a checkout total the seller must match exactly. The
 * underlying Decimal is untouched; this is a DISPLAY decision, and it is scoped
 * to this panel (product cards still show the real price to the fil).
 */
const ROUND = { round: true } as const;

export function CostPanel({
  offer,
  sku,
  className,
}: {
  offer: CountryOffer;
  sku: ProductSku | undefined;
  className?: string;
}) {
  const { t, locale } = useI18n();

  if (!sku) {
    return (
      <div
        className={cn(
          "rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-4 py-6 text-center",
          className,
        )}
      >
        <p className="text-sm font-semibold text-[var(--text-body)]">
          {t("product.noCombination")}
        </p>
      </div>
    );
  }

  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-md)]",
        className,
      )}
      aria-label={t("product.costBreakdown")}
    >
      {/* ── Inputs: visibly an addition, not two more headline numbers ── */}
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center bg-[var(--surface-sunken)] px-3 py-2.5">
        <Addend
          label={t("product.supplyPrice")}
          value={formatMoney(sku.traderPrice, locale, ROUND)}
        />
        <span
          aria-hidden="true"
          className="mx-auto grid h-7 w-7 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[20px] font-bold leading-none text-[var(--brand)] shadow-[var(--shadow-xs)]"
        >
          +
        </span>
        <Addend
          label={t("product.fulfillment")}
          value={formatMoney(offer.fulfillmentFee, locale, ROUND)}
          hint={t("product.fulfillmentHint")}
        />
      </div>

      {/* ── The headline. Everything above is arithmetic leading here. ── */}
      <div className="relative bg-[image:var(--brand-grad)] px-4 pb-4 pt-3.5 text-center text-[var(--text-on-brand)]">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 mx-auto h-[3px] w-16 rounded-b-full bg-[var(--color-accent-400)]"
        />
        <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/75">
          {t("product.costTitle")}
          <InfoTip text={t("product.costHint")} placement="top" />
        </p>
        {/* Unit qualifier rides the baseline of the figure — it is a footnote to
            the number, not a line of its own, and the panel is shorter for it.
            It is positioned OUT OF FLOW so the figure itself stays optically
            centred in the panel: the qualifier hangs off the inline edge and
            contributes nothing to the centring maths. `start-full`/`ms-*` are
            logical, so in Arabic it hangs off the other side automatically. */}
        <p className="mt-1.5 text-[34px] font-extrabold leading-none tracking-tight tabular-nums drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)] sm:text-[38px]">
          <span className="relative inline-block">
            {formatMoney(sku.costToDoor, locale, ROUND)}
            <span className="absolute bottom-[0.08em] start-full ms-1.5 whitespace-nowrap text-[11.5px] font-medium leading-none tracking-normal text-white/80 drop-shadow-none">
              {t("product.costUnit")}
            </span>
          </span>
        </p>
      </div>

      {/* ── The one accent-coloured figure on the panel. ── */}
      <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-center">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-body)]">
          {t("product.suggested")}
        </p>
        <p className="mt-1 text-[17px] font-extrabold tabular-nums text-[var(--color-accent-700)] dark:text-[var(--color-accent-300)]">
          {formatMoney(sku.suggestedMin, locale, ROUND)}
          <span className="mx-1.5 font-normal opacity-55">–</span>
          {formatMoney(sku.suggestedMax, locale, ROUND)}
        </p>
      </div>
    </section>
  );
}

function Addend({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0 text-center">
      <p className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-body)]">
        <span className="truncate">{label}</span>
        {hint && <InfoTip text={hint} placement="bottom" />}
      </p>
      <p className="mt-0.5 text-[15px] font-bold tabular-nums text-[var(--text-heading)]">
        {value}
      </p>
    </div>
  );
}

/**
 * Availability + logistics — one four-cell strip.
 *
 * "Stock" is the label and the STATE is the value, per the brief. The
 * out-of-stock wording is "Sold out" rather than the literal phrase: same
 * meaning, and it reads as a moment in the product's life rather than as an
 * error message.
 */
export function LogisticsStrip({
  offer,
  sku,
  className,
}: {
  offer: CountryOffer;
  sku: ProductSku | undefined;
  className?: string;
}) {
  const { t, locale } = useI18n();
  // Per-SKU, falling back to the offer only before a SKU is selected. Reading
  // `offer.logistics` unconditionally was the bug: two variants sold into the
  // same country from different origins showed one shared transit time.
  const l = sku?.logistics ?? offer.logistics;

  const stock = sku?.stock ?? 0;
  const inStock = sku?.inStock ?? false;
  const nf = new Intl.NumberFormat(
    locale === "ar" ? "ar-EG" : locale === "ru" ? "ru-RU" : "en-US",
  );

  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]",
        className,
      )}
      aria-label={t("product.logistics")}
    >
      <div className="grid grid-cols-2 gap-px bg-[var(--border-subtle)] sm:grid-cols-4">
        <Cell
          label={t("product.stock")}
          value={
            <span
              className={cn(
                "inline-flex items-center gap-1.5",
                inStock
                  ? "text-[var(--color-success)]"
                  : "text-[var(--color-danger)]",
              )}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
              />
              {inStock ? t("product.units", { n: nf.format(stock) }) : t("product.soldOut")}
            </span>
          }
        />
        <Cell label={t("product.shipsFrom")} value={l.shipsFromCode} />
        <Cell
          label={t("product.dispatch")}
          value={l.dispatchDays ? `${l.dispatchDays} ${t("product.days")}` : "—"}
        />
        <Cell
          label={t("product.delivery")}
          value={l.deliveryDays ? `${l.deliveryDays} ${t("product.days")}` : "—"}
        />
      </div>
    </section>
  );
}

function Cell({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-[var(--surface)] px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-body)]/70">
        {label}
      </p>
      <p className="mt-0.5 text-[13px] font-bold leading-tight tabular-nums text-[var(--text-heading)]">
        {value}
      </p>
    </div>
  );
}
