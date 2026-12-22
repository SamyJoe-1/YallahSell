"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { formatMoney, type CountryOffer, type Money, type ProductSku } from "@/lib/catalog";
import { CONTACT } from "@/lib/site";
import { InfoTip } from "./InfoTip";
import { Row } from "./Sheet";

/**
 * Cost breakdown — the hero band of the deal sheet.
 *
 * WHAT THIS IS NOT. It is not the competitor's shape: two grey input boxes, a
 * full-width solid-blue slab with a centred white figure, and a grey
 * "suggested" strip underneath. That stack is the single most recognisable
 * thing on pages in this category.
 *
 * WHAT IT IS. Two stacks side by side.
 *
 *   LEFT — the arithmetic, and only the arithmetic. The two addends and the "+"
 *   sit on ONE 285px column, the same column the floor-price panel below them
 *   occupies, in a `1fr auto 1fr` grid: the operator is therefore pinned to the
 *   exact centre of the panel it feeds, at every width and in both directions,
 *   with the unit cost pushed to the leading edge and the delivery fee to the
 *   trailing one. "236 … + … 25" reads as one sum landing on the figure
 *   directly beneath it, because geometrically that is what it is. No "=" is
 *   needed to say so — the notch and the alignment already do.
 *
 *   RIGHT — what the seller earns. The recommended price range on top, the
 *   commission it produces underneath. That column used to be a single short
 *   panel next to a tall one and read as dead space; it now carries the two
 *   facts a seller is actually shopping for.
 *
 * Every value arrives pre-computed as a decimal string. Nothing here adds two
 * money values in JavaScript — except the commission, which is flagged below.
 *
 * WHOLE UNITS ONLY. Every figure is rounded to the unit. These are planning
 * numbers a seller eyeballs against an ad budget, and ".20" on a five-digit
 * figure is noise — worse, it makes the recommended price read like a checkout
 * total that must be matched exactly. The underlying Decimal is untouched; this
 * is a DISPLAY decision scoped to this band.
 */
const ROUND = { round: true } as const;
/** Unit cost, operation fee and floor price: EXACT (same figure as the product card), never ".00". */
const EXACT = undefined;

/**
 * The width of the arithmetic column: 285px beside the earnings panel, the full
 * row once the two stack (narrow panel). Pure flex: the earnings panel grows 999
 * times faster, so it takes the spare room whenever they share a row, and this
 * column only stretches when it has the row to itself.
 *
 * It is a constant rather than two hard-coded classes because the whole point
 * is that the addends row and the floor panel are the SAME width — the "+"
 * being centred on the figure below it is not an approximation that a future
 * padding change is allowed to break.
 */
const FLOOR_COL = "min-w-0 flex-[1_1_285px]";

export function PriceBlock({
  offer,
  sku,
  info = false,
}: {
  offer: CountryOffer;
  sku: ProductSku | undefined;
  /**
   * Private "Information" view (a merchant's own Services SKU): same band, but
   * the operation fee, floor price and commission are NOT shown — for Services
   * the operation cost is dynamic, so any figure would be invented. Unit cost
   * and the recommended selling price stay.
   */
  info?: boolean;
}) {
  const { t, locale } = useI18n();

  // Display-only USD view. State lives here (above every early return) so one
  // flip converts the whole band in the same frame — no refetch. The target
  // "local" currency is always the offer's own, so switching SKU/country keeps
  // the toggle honest by construction.
  const [usd, setUsd] = React.useState(false);
  const rate = Number(offer.usdRate);
  const canSwitch = Number.isFinite(rate) && rate > 0;
  const inUsd = usd && canSwitch;

  const fmt = (m: Money, mode: "whole" | "one" = "whole"): string =>
    inUsd
      ? formatMoney(
          {
            amount: String(Number(m.amount) / rate),
            currencyCode: "USD",
            currencySymbol: "$",
          },
          locale,
        )
      : formatMoney(m, locale, mode === "one" ? EXACT : ROUND);

  const toggle = canSwitch ? (
    <CurrencyToggle
      inUsd={inUsd}
      localCode={offer.currencyCode}
      onToggle={() => setUsd((v) => !v)}
    />
  ) : null;

  if (!sku) {
    return (
      <Row label={t("product.costBreakdown")}>
        <p className="text-[13px] font-semibold text-[var(--text-body)]">
          {t("product.noCombination")}
        </p>
      </Row>
    );
  }

  /**
   * 017: dropshipping-only price gate. `sku.showPrice` already arrives
   * resolved (SKU override, else the product's default) — the client never
   * re-implements that inheritance. FALSE hides every money figure this panel
   * would otherwise print (unit cost, cost to door, suggested range) and
   * swaps in a contact prompt instead.
   */
  if (!sku.showPrice) {
    return <ContactManagers />;
  }

  return (
    <section
      className="bg-[var(--surface-sunken)] px-3.5 py-3.5"
      aria-label={t("product.costBreakdown")}
    >
      <div className="flex flex-wrap items-stretch gap-3">
        {/* ── The arithmetic column ─────────────────────────────────────────
               285px beside the earnings, full width when stacked. Everything in
               it is centred on the same vertical axis, which is what makes the
               sum legible without an operator glyph before the result. ── */}
        <div className={FLOOR_COL}>
          {info ? (
            <Addend
              label={t("product.supplyPrice")}
              value={fmt(sku.traderPrice, "one")}
            />
          ) : (
          <>
          {/* `1fr auto 1fr`: equal side tracks put the medallion dead centre
              regardless of how long either figure runs, and the addends spread
              to the outer edges instead of huddling. */}
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2">
            <Addend
              label={t("product.supplyPrice")}
              value={fmt(sku.traderPrice, "one")}
            />
            <span
              aria-hidden="true"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[22px] font-bold leading-none text-[var(--brand)] shadow-[var(--shadow-xs)]"
            >
              +
            </span>
            <Addend
              align="end"
              label={t("product.fulfillment")}
              value={fmt(offer.fulfillmentFee, "one")}
              hint={t("product.fulfillmentHint")}
            />
          </div>

          {/* ── The result. Centred content, because the two addends above it
                 are now spread to its two edges and the sum belongs on their
                 axis. ── */}
          <div className="relative mt-3 overflow-hidden rounded-[var(--radius-sm)] bg-[image:var(--brand-grad)] px-4 pb-3.5 pt-[18px] text-center text-[var(--text-on-brand)] shadow-[var(--shadow-brand)]">
            {/* The notch — an iPhone notch, not a tab.
                It used to rise OUT of the panel, sitting in the gap above it
                as a detached sliver that read as a rendering artefact. It now
                hangs from the panel's own top edge, INSIDE its bounds, wider
                and shallower: a cut-out in the surface rather than a flag
                planted on it. That is also why the panel keeps
                `overflow-hidden` — the shape is part of the panel. */}
            <span
              aria-hidden="true"
              className="absolute left-1/2 top-0 h-[7px] w-[96px] -translate-x-1/2 rounded-b-full bg-[var(--color-accent-400)]"
            />
            <p className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.11em] text-white/85">
              {t("product.costTitle")}
              <InfoTip text={t("product.costHint")} placement="top" />
            </p>
            <p className="mt-1.5 flex flex-wrap items-baseline justify-center gap-x-1.5">
              <span className="text-[34px] font-extrabold leading-none tracking-tight tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)] sm:text-[40px]">
                {fmt(sku.costToDoor, "one")}
              </span>
              <span className="text-[11px] font-medium text-white/85">
                {t("product.costUnit")}
              </span>
            </p>
          </div>
          </>
          )}
        </div>

        <Earnings sku={sku} hideCommission={info} fmt={fmt} toggle={toggle} />
      </div>
    </section>
  );
}

/**
 * The "contact our Account Managers" replacement for the price band (017).
 *
 * Same section shell and padding as the priced state above it, so the sheet's
 * height does not jump between a priced SKU and a contact-only one. One line
 * of copy, the phone number as a `tel:` link (so it is one tap on mobile, not
 * just a string to copy), and a small WhatsApp button — the two channels a
 * seller might actually use, nothing else competing for attention.
 */
function ContactManagers() {
  const { t } = useI18n();
  return (
    <section
      className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-sunken)] px-3.5 py-3.5"
      aria-label={t("product.contactManagers")}
    >
      <div className="min-w-0 flex-1 basis-[180px]">
        <p className="text-[13px] font-extrabold text-[var(--text-heading)]">
          {t("product.contactManagers")}
        </p>
        <p className="mt-0.5 text-[12px] text-[var(--text-body)]">
          {t("product.contactManagersSub")}
        </p>
        <a
          href={CONTACT.phoneTel}
          dir="ltr"
          aria-label={`${t("product.callUs")} — ${CONTACT.whatsappDisplay}`}
          className="mt-1.5 inline-block text-[13.5px] font-bold tabular-nums text-[var(--brand)] hover:underline"
        >
          {CONTACT.whatsappDisplay}
        </a>
      </div>
      <a
        href={CONTACT.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${t("contact.whatsapp")} — ${CONTACT.whatsappDisplay}`}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#25D366] px-3 py-2 text-[12px] font-bold text-white shadow-[var(--shadow-xs)] transition hover:brightness-95"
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

/**
 * What the seller charges, and what they keep — the trailing column.
 *
 * WHY THE TWO ARE STACKED AND NOT SEPARATE. The commission is a FUNCTION of the
 * recommended price; showing it anywhere else forced the reader to hold one
 * number in their head while looking at the other. Stacked under a hairline it
 * reads as "charge this → keep that", which is the sentence the page exists to
 * say.
 *
 * ONLY THE TOP OF THE COMMISSION IS PUBLISHED. The bottom of the range is not
 * shown here and must not be added back: it is internal. One figure — the
 * ceiling — behind the words "up to".
 *
 * MATH TIER. The figure is `suggestedMax − costToDoor` in JavaScript floats,
 * which is deliberate and confined: an ESTIMATE for planning, in the same tier
 * as the ROI calculator, rounded to the unit for display. Every figure the
 * platform stands behind — unit cost, fulfillment fee, cost to door, the band
 * itself — is computed with Decimal on the server and only displayed here.
 * Nothing downstream reads this.
 *
 * The commission half hides itself rather than rendering "0" or a negative: a
 * SKU whose recommended price does not clear its own floor is a data problem,
 * and printing "commission 0" would read as a promise the page cannot keep.
 */
function Earnings({
  sku,
  hideCommission = false,
  fmt,
  toggle,
}: {
  sku: ProductSku;
  hideCommission?: boolean;
  fmt: (m: Money) => string;
  toggle: React.ReactNode;
}) {
  const { t } = useI18n();

  const high = Number(sku.suggestedMax.amount) - Number(sku.costToDoor.amount);
  const hasCommission = !hideCommission && Number.isFinite(high) && high > 0;

  const money = (n: number) =>
    fmt({
      amount: String(n),
      currencyCode: sku.suggestedMax.currencyCode,
      currencySymbol: sku.suggestedMax.currencySymbol,
    });

  return (
    <div className="flex min-w-0 flex-[999_1_210px] flex-col justify-center gap-2.5 rounded-[var(--radius-sm)] border border-[color-mix(in_srgb,var(--color-accent-500)_38%,transparent)] bg-[color-mix(in_srgb,var(--color-accent-500)_7%,var(--surface))] px-3.5 py-3">
      <div>
        <div className="flex items-start justify-between gap-2">
          <p className="text-[9.5px] font-bold uppercase leading-tight tracking-[0.1em] text-[var(--color-accent-700)] dark:text-[var(--color-accent-300)]">
            {t("product.sellFor")}
          </p>
          {toggle}
        </div>
        <p className="mt-1.5 text-[18px] font-extrabold leading-none tabular-nums text-[var(--color-accent-700)] dark:text-[var(--color-accent-300)]">
          {fmt(sku.suggestedMin)}
          <span className="mx-1 font-normal opacity-55">–</span>
          {fmt(sku.suggestedMax)}
        </p>
      </div>

      {hasCommission && (
        <div className="border-t border-[color-mix(in_srgb,var(--color-accent-500)_26%,transparent)] pt-2.5">
          <p className="flex items-center gap-1 text-[9.5px] font-bold uppercase leading-tight tracking-[0.1em] text-[var(--text-faint)]">
            {t("product.commission")}
            <InfoTip text={t("product.commissionHint")} placement="bottom" />
          </p>
          {/* `items-start` pins both children to the TOP of the row, not the
              text baseline — the widget is padded and 20px tall, so aligning
              on baseline buried the sup near its vertical middle instead of
              its top. `-translate-y-1.5` then lifts the sup a few px past
              that top edge, which is what actually reads as a superscript
              instead of a caption sitting beside the figure. */}
          <p className="mt-1.5 flex items-start gap-1">
            <span className="inline-flex items-baseline rounded-[var(--radius-xs)] bg-[color-mix(in_srgb,var(--color-success)_16%,transparent)] px-2 py-1 text-[20px] font-extrabold leading-none tabular-nums text-[var(--color-success)]">
              <span aria-hidden="true">+</span>
              {money(high)}
            </span>
            <sup className="static -translate-y-0.5 text-[9px] font-bold normal-case leading-none text-[var(--text-faint)]">
              {t("product.upTo")}
            </sup>
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Small pill that flips the band between the offer's local currency and USD.
 * It names the currency you will GET ("USD" while local, the local code while
 * in USD). The icon is the only animated part: it half-turns on every flip and
 * nudges on hover.
 */
function CurrencyToggle({
  inUsd,
  localCode,
  onToggle,
}: {
  inUsd: boolean;
  localCode: string;
  onToggle: () => void;
}) {
  const target = inUsd ? localCode : "USD";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`Show prices in ${target}`}
      title={`Show prices in ${target}`}
      className="group inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand)_10%,transparent)] px-2 py-[3px] text-[10px] font-extrabold leading-none tracking-[0.06em] text-[var(--brand)] transition hover:bg-[color-mix(in_srgb,var(--brand)_18%,transparent)] active:bg-[color-mix(in_srgb,var(--brand)_26%,transparent)]"
    >
      {target}
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={cn(
          "h-3 w-3 transition-transform duration-500 ease-out motion-reduce:transition-none group-hover:scale-110",
          inUsd ? "rotate-180" : "rotate-0",
        )}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 8h15" />
        <path d="m15 4 4 4-4 4" />
        <path d="M20 16H5" />
        <path d="m9 12-4 4 4 4" />
      </svg>
    </button>
  );
}

/**
 * One input: its own label, its own figure. Never a bare number.
 *
 * `align` is what spreads the pair to the two edges of the arithmetic column —
 * the leading addend hugs the start, the trailing one the end, and the "+"
 * owns the middle. `text-end` is logical, so the pair mirrors in Arabic
 * without a second rule.
 */
function Addend({
  label,
  value,
  hint,
  align = "start",
}: {
  label: string;
  value: string;
  hint?: string;
  align?: "start" | "end";
}) {
  const end = align === "end";
  return (
    <div className={cn("min-w-0", end && "text-end")}>
      <p
        className={cn(
          "flex items-center gap-1 text-[10px] font-bold uppercase leading-tight tracking-[0.09em] text-[var(--text-faint)]",
          end && "justify-end",
        )}
      >
        <span className="truncate">{label}</span>
        {hint && <InfoTip text={hint} placement="bottom" />}
      </p>
      <p className="mt-1 text-[18px] font-extrabold leading-none tabular-nums text-[var(--text-heading)]">
        {value}
      </p>
    </div>
  );
}

/**
 * Availability + logistics — ONE line, not four boxed tiles.
 *
 * Four metrics never needed four bordered cards with four labels stacked over
 * four values; that is ~66px and a lot of chrome for four short facts. As an
 * inline strip with hairline separators it reads left to right like a status
 * line, which is what it actually is.
 *
 * STOCK IS A BARE NUMBER. The row is already labelled "Availability" in the
 * sheet's gutter, so "1,240 units available" beside it said the same word
 * twice. The figure stands alone with its state dot, and the dot breathes
 * (`cs-stock-dot`) — a live-looking indicator is doing the job "available" was
 * doing, in no horizontal space at all. It keeps its state colour because it
 * is the only fact here that can be BAD.
 *
 * SHIPS-FROM IS FETCHED AND NOT SHOWN. Deliberate, and deliberately not removed
 * from the query: the origin country is real data the sheet may surface again,
 * and it is what the two lane figures below are derived from. It is hidden
 * because a seller reselling into their own market does not act on it — it only
 * invited questions about the supply chain.
 *
 * TIME IS SHOWN AS A FLOOR, NOT A RANGE. The lanes are stored as "1-3" days.
 * Printing the range makes the ceiling the number people remember and turns
 * every lane into a worst case. The strip prints the BEST case with an explicit
 * "from" — honest (it is exactly what "from" means), compact, and it leaves the
 * full range to be discussed where it belongs: with a human, on the call.
 */
export function LogisticsRow({
  offer,
  sku,
}: {
  offer: CountryOffer;
  sku: ProductSku | undefined;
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
    <Row label={t("product.availability")}>
      {/* Spread across the row's full width, stock at the start, fulfilment
          at the end, confirmation pinned dead centre — three facts read as
          three positions instead of a left-packed cluster with dead space
          trailing it. Hairlines dropped: at `justify-between` spacing they no
          longer sit between neighbours, they'd float in blank space. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[12.5px] leading-tight">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 font-bold tabular-nums",
            onRequest
              ? "text-[var(--text-faint)]"
              : inStock
                ? "text-[var(--color-success)]"
                : "text-[var(--color-danger)]",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full bg-current",
              inStock && !onRequest && "cs-stock-dot",
            )}
          />
          {onRequest ? (
            t("product.onRequest")
          ) : inStock ? (
            <>
              {nf.format(stock)}
              <span className="ms-1 font-semibold">{t("product.unit")}</span>
            </>
          ) : (
            t("product.soldOut")
          )}
        </span>
        {/* `l.shipsFromCode` stays in the payload — see the note above. */}
        <Lane label={t("product.confirmation")} days={l.dispatchDays} />
        <Lane label={t("product.fulfilment")} days={l.deliveryDays} />
      </div>
    </Row>
  );
}

/**
 * One lane, as its best case.
 *
 * Takes the stored range ("1-3", "2", "1 - 3 days") and prints its FLOOR behind
 * a "from". The parse is defensive on purpose: this string comes from operator
 * input in the old admin and has never been schema-constrained, so anything
 * unparseable degrades to an em dash rather than rendering "NaN days".
 *
 * A floor of ZERO IS NOT "NaN days" and must not fall into the em-dash case —
 * it is real data (the lane genuinely turns same-day) and was previously
 * indistinguishable on screen from "we don't know". It gets its own word,
 * "Same day", rather than "0 days": a seller reads "0" as a placeholder that
 * was never filled in, not as a promise.
 */
function Lane({ label, days }: { label: string; days?: string | null }) {
  const { t } = useI18n();
  const min = minDays(days);

  return (
    <span className="inline-flex items-baseline gap-1 text-[var(--text-faint)]">
      {label}
      {min === null ? (
        <span className="font-bold text-[var(--text-heading)]">—</span>
      ) : min === 0 ? (
        <span className="font-bold text-[var(--text-heading)]">
          {t("product.sameDay")}
        </span>
      ) : (
        <>
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em]">
            {t("product.fromDays")}
          </span>
          <span className="font-bold tabular-nums text-[var(--text-heading)]">
            {min}
          </span>
          <span>{min === 1 ? t("product.day") : t("product.days")}</span>
        </>
      )}
    </span>
  );
}

/**
 * First whole number in the stored lane string, or null if there isn't one.
 * Zero is a valid result and is returned as-is — it is NOT folded into the
 * null/unparseable case (see the "Same day" note on `Lane`).
 */
function minDays(raw?: string | null): number | null {
  if (!raw) return null;
  const m = /\d+/.exec(raw);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
