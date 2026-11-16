"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { currencyLabel } from "@/lib/currency";
import type { CountryOffer, ProductSku } from "@/lib/catalog";

/**
 * ROI Calculator — COD unit economics for the selected SKU.
 *
 * THE MODEL IS v1'S, UNCHANGED. Only the chrome moved: the inputs and the
 * readout used to be six individually bordered mini-cards, which is the card
 * stack again at a smaller scale. They are now cells of two hairline-divided
 * frames, matching the deal sheet this drawer opens inside.
 *
 * Cash-on-delivery is not retail: you pay for the goods and for the ads on
 * every ORDER, but you only collect on the ones actually delivered.
 *
 *     adCost = sellingPrice / targetRoas
 *     profit = sellingPrice x deliveryRate - unitCost - adCost
 *     margin = (sellingPrice - unitCost - adCost) / sellingPrice
 *     maxCpa = sellingPrice x deliveryRate - unitCost
 *     beRoas = sellingPrice / maxCpa            (infinite when maxCpa <= 0)
 *
 * The delivery rate is the term that makes this honest. Drop it and a product
 * looks profitable at a 55% delivery rate while it is in fact burning cash —
 * exactly the mistake this panel exists to prevent.
 *
 * FLOATS ARE CORRECT HERE, AND ONLY HERE. This is a slider-driven simulation
 * and its output is an estimate. Every figure the platform stands behind — unit
 * cost, fulfillment fee, cost to door, the price band — is computed with
 * Decimal on the server and merely displayed.
 *
 * SETTLE DELAY. Outputs do not track the slider frame-for-frame. Dragging ROAS
 * across its range would otherwise flash ~40 intermediate profit figures, which
 * reads as noise and makes the number feel untrustworthy. Inputs stay live (the
 * thumb, its bubble, the allocation bar all move at 60fps); the FIGURES wait
 * ~160ms after the last change, dim while they wait, then fade in. The pause is
 * doing real perceptual work, not faking latency for its own sake.
 */

const SETTLE_MS = 160;

export function RoiCalculator({
  offer,
  sku,
  className,
}: {
  offer: CountryOffer;
  sku: ProductSku;
  className?: string;
}) {
  const { t, locale } = useI18n();

  // WHOLE UNITS ONLY, same law as the cost band above this panel: cents on a
  // five-digit planning figure are noise, and a floor price ending in ".99"
  // here while the sheet above shows the rounded whole unit read as two
  // different numbers for the same fact.
  const cost = Math.round(Number(sku.costToDoor.amount));
  // Opens at the TOP of the server's own recommended range — the same
  // "Recommended Selling Price" figure shown in the cost band above, not a
  // locally invented markup. A seller dragging the slider down from there
  // reads as negotiating a deal; opening anywhere else means this panel's
  // number and the sheet's number disagree before the calculator has done
  // anything.
  const openingPrice = Math.round(Number(sku.suggestedMax.amount));

  const [price, setPrice] = React.useState(openingPrice);
  const [roas, setRoas] = React.useState(5);
  const [rate, setRate] = React.useState(60);

  // Adjusted during render against a tracked prop rather than in an effect:
  // React re-runs immediately with the new state and never commits the stale
  // frame, so there is no flash of the previous variant's numbers.
  const [basis, setBasis] = React.useState(sku.id);
  if (basis !== sku.id) {
    setBasis(sku.id);
    setPrice(openingPrice);
  }

  // `live` is what the controls show; `settled` is what the figures show.
  const live = React.useMemo(
    () => compute(price, roas, rate, cost),
    [price, roas, rate, cost],
  );
  const [settled, setSettled] = React.useState(live);
  const [settling, setSettling] = React.useState(false);

  const signature = `${price}|${roas}|${rate}|${cost}`;
  const lastSignature = React.useRef(signature);

  React.useEffect(() => {
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    setSettling(true);
    const id = window.setTimeout(() => {
      setSettled(compute(price, roas, rate, cost));
      setSettling(false);
    }, SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [signature, price, roas, rate, cost]);

  const losing = settled.profit < 0;
  const nf = new Intl.NumberFormat(
    locale === "ar" ? "ar-SA" : locale === "ru" ? "ru-RU" : "en-US",
    { maximumFractionDigits: 2 },
  );
  const cur = currencyLabel(offer.currencyCode, offer.currencySymbol, locale);
  const money = (n: number) => `${cur} ${nf.format(n)}`;

  // The bar tracks the slider live — it is a shape, not a figure, so smoothing
  // it in CSS is enough and a settle delay would just make it feel laggy.
  const profitShare = clamp(100 - live.costShare - live.adShare, 0, 100);

  return (
    /* ── Two columns, decided by THIS PANEL'S width, not the viewport ────────
       The panel lives inside the page's right column, so a viewport breakpoint
       was measuring the wrong box: it collapsed to stacked full-width rows
       while the panel still had 900px to work with, and it would keep the two
       columns if the panel were ever narrowed for another reason.

       So it is one `flex-wrap` on declared floors instead: 270px each — below
       that a slider rail collides with its end labels and the stat figures
       start wrapping mid-number. ── */
    <div className={cn("flex flex-wrap gap-x-5 gap-y-3", className)}>
      {/* ── Controls ── */}
      <div className="flex min-w-0 flex-1 basis-[270px] flex-col gap-2.5">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--border-subtle)]">
          <Cell label={t("product.costTitle")}>
            <output className="block text-[14px] font-extrabold tabular-nums text-[var(--text-heading)]">
              {money(cost)}
            </output>
          </Cell>
          <Cell label={t("product.sellingPrice")} asLabel>
            <div className="flex items-baseline gap-1">
              <span className="text-[10px] font-bold text-[var(--text-body)]/70">
                {cur}
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step={1}
                value={Number.isFinite(price) ? price : 0}
                onChange={(e) =>
                  setPrice(Math.max(0, Math.round(Number(e.target.value))))
                }
                aria-label={t("product.sellingPrice")}
                className="w-full bg-transparent text-[14px] font-extrabold tabular-nums text-[var(--text-heading)] outline-none"
              />
            </div>
          </Cell>
        </div>

        <Slider
          label={t("product.targetRoas")}
          bubble={`${nf.format(roas)}x`}
          min={1}
          max={10}
          step={0.1}
          value={roas}
          onChange={setRoas}
          minLabel={t("product.aggressive")}
          maxLabel={t("product.efficient")}
          note={`${t("product.adSpend")} ${money(live.adCost)}`}
        />
        <Slider
          label={t("product.deliveryRate")}
          bubble={`${rate}%`}
          min={30}
          max={100}
          step={1}
          value={rate}
          onChange={setRate}
          minLabel="30%"
          maxLabel="100%"
        />

        {/* ── The verdict, under the controls that produce it ──────────────
               It used to close the readout column, which put it at the far
               end of the panel from the two sliders that decide it — the
               seller changed ROAS on the left and the sentence about ROAS
               updated in their peripheral vision on the right. Directly under
               the sliders it is in the same eye path as the drag, so raising
               ROAS until the line turns green is one continuous motion. ── */}
        <p
          role="status"
          className={cn(
            "cs-settle-fade rounded-[var(--radius-xs)] border-s-[3px] px-2.5 py-1.5 text-[11.5px] font-bold",
            losing
              ? "border-[var(--color-danger)] bg-[color-mix(in_srgb,var(--color-danger)_9%,transparent)] text-[var(--color-danger)]"
              : "border-[var(--color-success)] bg-[color-mix(in_srgb,var(--color-success)_9%,transparent)] text-[var(--color-success)]",
          )}
        >
          {losing ? t("product.losing") : t("product.profitable")}
        </p>
      </div>

      {/* ── Readout ──
          `@container` here is what lets the stat grid below measure ITSELF:
          the cards reflow on the width this column actually got, whether that
          came from a wrapped phone layout or a narrow desktop column. ── */}
      <div className="@container flex min-w-0 flex-1 basis-[270px] flex-col gap-2.5">
        <Allocation
          cost={live.costShare}
          ads={live.adShare}
          profit={profitShare}
          losing={losing}
        />

        <div
          className={cn(
            /* Three tracks while there is room; one cell per row once this
               column is down to 300px, where three columns would leave each
               figure ~90px and wrap "236.25" onto two lines. */
            "cs-settle-fade grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--border-subtle)] @max-[300px]:grid-cols-1",
            settling ? "cs-settling" : "cs-settled",
          )}
          aria-busy={settling}
        >
          <Stat
            wide
            label={t("product.takeHome")}
            value={money(settled.profit)}
            sub={t("product.perUnit")}
            tone={losing ? "bad" : "good"}
          />
          <Stat
            label={t("product.breakEven")}
            value={
              Number.isFinite(settled.breakEven)
                ? `${nf.format(settled.breakEven)}x`
                : "—"
            }
            sub={t("product.targetRoas")}
          />
          <Stat
            label={t("product.margin")}
            value={`${nf.format(settled.margin)}%`}
            /* Margin is per DELIVERED order, so it stays positive on a config
               that loses money once the delivery rate applies. Reading
               "34% Healthy" above "you're losing money" is a contradiction the
               seller would have to resolve, so the verdict follows profit. */
            sub={
              losing || settled.margin < 20
                ? t("product.thin")
                : t("product.healthy")
            }
            tone={losing ? "bad" : undefined}
          />
          <Stat
            wide
            label={t("product.maxCpa")}
            value={money(Math.max(0, settled.maxCpa))}
            sub={t("product.beforeLoss")}
          />
        </div>
      </div>
    </div>
  );
}

// ── Model ────────────────────────────────────────────────────────────────────

function compute(price: number, roas: number, rate: number, cost: number) {
  const deliveryRate = rate / 100;
  const adCost = roas > 0 ? price / roas : 0;
  const collected = price * deliveryRate;
  const profit = collected - cost - adCost;
  const maxCpa = collected - cost;
  return {
    adCost,
    profit,
    maxCpa,
    breakEven: maxCpa > 0 ? price / maxCpa : Infinity,
    margin: price > 0 ? ((price - cost - adCost) / price) * 100 : 0,
    // Clamped so a loss-making configuration cannot render a negative width.
    costShare: price > 0 ? clamp((cost / price) * 100, 0, 100) : 0,
    adShare: price > 0 ? clamp((adCost / price) * 100, 0, 100) : 0,
  };
}

// ── Pieces ───────────────────────────────────────────────────────────────────

/**
 * One input cell. `asLabel` wraps it in a <label> so clicking the caption
 * focuses the field; the read-only cell stays a <div>, because a label with no
 * control is a lie to assistive tech.
 */
function Cell({
  label,
  children,
  asLabel,
}: {
  label: string;
  children: React.ReactNode;
  asLabel?: boolean;
}) {
  const inner = (
    <>
      <span className="block text-[9px] font-bold uppercase tracking-[0.1em] text-[var(--text-faint)]">
        {label}
      </span>
      {children}
    </>
  );
  const className =
    "block bg-[var(--surface)] px-2.5 py-1.5 focus-within:bg-[color-mix(in_srgb,var(--brand)_5%,var(--surface))]";
  return asLabel ? (
    <label className={className}>{inner}</label>
  ) : (
    <div className={className}>{inner}</div>
  );
}

/**
 * Single-thumb slider, styled to match the price filter on /all-products —
 * same rail, same gradient fill, same label riding the thumb.
 */
function Slider({
  label,
  bubble,
  min,
  max,
  step,
  value,
  onChange,
  minLabel,
  maxLabel,
  note,
}: {
  label: string;
  bubble: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (n: number) => void;
  minLabel: string;
  maxLabel: string;
  note?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-faint)]">
          {label}
        </span>
        {note && (
          <span className="truncate text-[10px] tabular-nums text-[var(--text-body)]/70">
            {note}
          </span>
        )}
      </div>
      <div className="cs-srange" style={{ "--v": pct } as React.CSSProperties}>
        <output
          className="cs-srange-bubble"
          style={{ "--v": pct } as React.CSSProperties}
        >
          {bubble}
        </output>
        <div className="cs-srange-track" aria-hidden="true">
          <div className="cs-srange-fill" />
        </div>
        <input
          type="range"
          className="cs-srange-input"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          aria-valuetext={bubble}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
      <div className="-mt-1 flex justify-between text-[9.5px] text-[var(--text-body)]/60">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  tone,
  wide,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "good" | "bad";
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "bg-[var(--surface)] px-2.5 py-2",
        /* The span must be dropped in the one-column state, not merely
           ignored: `span 2` in a single-track grid CREATES an implicit second
           column and the cell overflows the panel. */
        wide && "col-span-2 @max-[300px]:col-span-1",
      )}
    >
      <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-[var(--text-faint)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 font-extrabold leading-tight tabular-nums",
          wide ? "text-[18px]" : "text-[13.5px]",
          tone === "bad"
            ? "text-[var(--color-danger)]"
            : tone === "good"
              ? "text-[var(--color-success)]"
              : "text-[var(--text-heading)]",
        )}
      >
        {value}
      </p>
      <p className="text-[9.5px] text-[var(--text-body)]/65">{sub}</p>
    </div>
  );
}

/**
 * Where each sale goes — an outlined ring, with its key beside it.
 *
 * WHY IT STOPPED BEING A BAR. A horizontal stacked bar under a price
 * calculator is the single most-copied component in this category; ours was
 * one of them, down to the percentages sitting inside the segments. It also
 * could not label itself at 30px tall, so it needed a legend underneath —
 * which meant paying for a legend AND getting a generic shape.
 *
 * The ring costs more height and that is the trade being made deliberately:
 * three parts of a whole read better as a circle, the key moves to the
 * ring's side (where the three figures line up as a readable column instead
 * of a wrapping strip), and the profit share lands in the middle where the
 * eye already is. Nobody else's page looks like this.
 *
 * THE GEOMETRY IS IN PERCENT. `pathLength="100"` re-scales the circle so one
 * dash unit IS one percent — the arcs are the model's numbers, unconverted,
 * with no circumference constant to keep in sync with the radius. Segments
 * transition their dash geometry, so a slider drag sweeps them.
 *
 * It tracks the slider LIVE, like the bar did: a shape is not a figure, and a
 * settle delay on it would just feel laggy.
 */
function Allocation({
  cost,
  ads,
  profit,
  losing,
}: {
  cost: number;
  ads: number;
  profit: number;
  losing: boolean;
}) {
  const { t } = useI18n();
  const profitColor = losing ? "var(--color-danger)" : "var(--cs-alloc-profit)";
  const parts = [
    { label: t("product.cost"), pct: cost, color: "var(--cs-alloc-cost)" },
    { label: t("product.ads"), pct: ads, color: "var(--cs-alloc-ads)" },
    { label: t("product.profit"), pct: profit, color: profitColor },
  ];

  return (
    <div>
      <div
        role="img"
        aria-label={parts
          .map((p) => `${p.label} ${Math.round(p.pct)}%`)
          .join(", ")}
        className="flex items-center gap-3 rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5"
      >
        {/* Key first in the DOM and on the inline-start edge: it is the
            sentence, the ring is the illustration. Mirrors in Arabic on its
            own — nothing here is physically positioned. */}
        <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
          {parts.map((p) => (
            <li
              key={p.label}
              className="flex items-baseline gap-1.5 text-[10.5px] leading-none"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 self-center rounded-full"
                style={{ backgroundColor: p.color }}
              />
              <span className="min-w-0 truncate text-[var(--text-body)]/80">
                {p.label}
              </span>
              <span className="font-extrabold tabular-nums text-[var(--text-heading)]">
                {Math.round(p.pct)}%
              </span>
            </li>
          ))}
        </ul>

        <svg
          viewBox="0 0 42 42"
          aria-hidden="true"
          className="h-[92px] w-[92px] shrink-0 -rotate-90"
        >
          <circle
            cx="21"
            cy="21"
            r="16"
            fill="none"
            strokeWidth="5"
            className="stroke-[var(--border-subtle)]"
          />
          {/* Arcs are laid end to end by offsetting each one by everything
              drawn before it. Negative offset = advance along the path. */}
          {parts.map((p, i) => {
            const start = parts
              .slice(0, i)
              .reduce((sum, prev) => sum + prev.pct, 0);
            return (
              <circle
                key={p.label}
                className="cs-donut-seg"
                cx="21"
                cy="21"
                r="16"
                fill="none"
                stroke={p.color}
                strokeWidth="5"
                pathLength={100}
                strokeDasharray={`${Math.max(0, p.pct)} ${Math.max(0, 100 - p.pct)}`}
                strokeDashoffset={-start}
              />
            );
          })}
          {/* Counter-rotated back to upright — the parent's -90° only exists
              to start the first arc at 12 o'clock. */}
          <g transform="rotate(90 21 21)">
            <text
              x="21"
              y="20.4"
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-[var(--text-heading)] text-[9px] font-extrabold [font-variant-numeric:tabular-nums]"
            >
              {Math.round(profit)}%
            </text>
            <text
              x="21"
              y="26"
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-[var(--text-faint)] text-[4.2px] font-bold uppercase tracking-[0.08em]"
            >
              {t("product.profit")}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}
