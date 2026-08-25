"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { formatMoney, type CountryOffer, type ProductSku } from "@/lib/catalog";
import { CONTACT } from "@/lib/site";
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

  /**
   * 017: dropshipping-only price gate. `sku.showPrice` already arrives
   * resolved (SKU override, else the product's default) — the client never
   * re-implements that inheritance. FALSE hides every money figure this panel
   * would otherwise print (unit cost, cost to door, suggested range) and
   * swaps in a contact prompt instead, in the same card shell.
   */
  if (!sku.showPrice) {
    return <ContactManagers className={className} />;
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

/**
 * The "contact our Account Managers" replacement for the price card (017).
 * Same card shell (border, radius, shadow) as the priced state, so it slots
 * into the buy box without changing the layout around it.
 */
function ContactManagers({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <section
      className={cn(
        "flex flex-col items-center gap-2.5 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-5 text-center shadow-[var(--shadow-md)]",
        className,
      )}
      aria-label={t("product.contactManagers")}
    >
      <p className="text-[14px] font-extrabold text-[var(--text-heading)]">
        {t("product.contactManagers")}
      </p>
      <p className="text-[12px] text-[var(--text-body)]">
        {t("product.contactManagersSub")}
      </p>
      <a
        href={CONTACT.phoneTel}
        dir="ltr"
        aria-label={`${t("product.callUs")} — ${CONTACT.whatsappDisplay}`}
        className="text-[14px] font-bold tabular-nums text-[var(--brand)] hover:underline"
      >
        {CONTACT.whatsappDisplay}
      </a>
      <a
        href={CONTACT.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${t("contact.whatsapp")} — ${CONTACT.whatsappDisplay}`}
        className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 py-2 text-[12px] font-bold text-white shadow-[var(--shadow-xs)] transition hover:brightness-95"
      >
        <WhatsAppGlyph className="h-4 w-4" />
        {t("contact.whatsapp")}
      </a>
    </section>
  );
}

function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="currentColor" aria-hidden="true">
      <path d="M16.02 3.2c-7.06 0-12.8 5.73-12.8 12.79 0 2.25.59 4.45 1.71 6.39L3.1 28.8l6.6-1.73a12.76 12.76 0 0 0 6.31 1.66h.01c7.05 0 12.79-5.74 12.79-12.8 0-3.42-1.33-6.63-3.74-9.05a12.7 12.7 0 0 0-9.05-3.75Zm0 23.32h-.01c-1.9 0-3.77-.51-5.4-1.48l-.39-.23-4.02 1.05 1.07-3.92-.25-.4a10.6 10.6 0 0 1-1.63-5.67c0-5.87 4.78-10.64 10.64-10.64 2.84 0 5.51 1.11 7.52 3.12a10.56 10.56 0 0 1 3.11 7.53c0 5.87-4.77 10.64-10.64 10.64Zm5.84-7.97c-.32-.16-1.89-.93-2.18-1.04-.29-.11-.5-.16-.71.16-.21.32-.82 1.04-1.01 1.25-.18.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.89-1.78-2.21-.18-.32-.02-.5.14-.66.15-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.71-1.73-.98-2.37-.26-.62-.52-.53-.71-.54l-.61-.01c-.21 0-.56.08-.85.4-.29.32-1.11 1.09-1.11 2.66s1.14 3.08 1.3 3.29c.16.21 2.24 3.43 5.44 4.81.76.33 1.35.52 1.81.67.76.24 1.46.21 2.01.13.61-.09 1.89-.77 2.16-1.52.26-.75.26-1.38.18-1.52-.08-.13-.29-.21-.61-.37Z" />
    </svg>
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
  // 023: a SKU nobody has ever set a real figure for reads as neither in
  // stock nor sold out — it's simply not decided yet.
  const onRequest = sku?.onRequest ?? true;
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
                onRequest
                  ? "text-[var(--text-body)]"
                  : inStock
                    ? "text-[var(--color-success)]"
                    : "text-[var(--color-danger)]",
              )}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
              />
              {onRequest
                ? t("product.onRequest")
                : inStock
                  ? t("product.units", { n: nf.format(stock) })
                  : t("product.soldOut")}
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
