"use client";

import * as React from "react";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { ProductDetail } from "@/lib/catalog";
import { stripHtml } from "@/lib/text";
import { SITE } from "@/lib/site";
import { orgRef } from "@/lib/structured-data";
import {
  activeGroups,
  applyChoice,
  buildIndex,
  canonicalKey,
  carrySelection,
  initialSelection,
} from "@/lib/variants";
import { ProductGallery } from "./ProductGallery";
import { VarietyPicker } from "./VarietyPicker";
import { CostPanel, LogisticsStrip } from "./CostPanel";
import { RoiCalculator } from "./RoiCalculator";
import { ServicesPanel, MANAGER_PHONE } from "./ServicesPanel";
import { TipsPanel } from "./TipsPanel";
import { Collapse } from "./Collapse";
import { InfoTip } from "./InfoTip";
import { ProductBadge } from "@/lib/badges";
import { Assurance } from "./Assurance";
import { SpecPanel } from "./SpecPanel";

/**
 * Product detail — orchestrator.
 *
 * WHAT THIS PAGE IS. A supply sheet for a seller who will resell on their own
 * store. There is no cart, no quantity stepper and no "Buy now", because the
 * visitor is not the end customer and never will be. The decision being
 * supported is "can I make money on this SKU, in this country", so the page is
 * organised around cost, stock and logistics — not around desire.
 *
 * WHY EVERYTHING IS LOCAL STATE. All offers and all their SKUs arrived in the
 * single product payload (≤6 countries × ≤ a few dozen SKUs — small). Switching
 * the country chip therefore repaints price, currency, SKU code, logistics and
 * the calculator in the SAME FRAME: no refetch, no spinner, no URL change, no
 * loading skeleton. A seller comparing four countries does it at the speed of
 * thought, and the server sees one request for the whole session.
 *
 * FOLD DISCIPLINE (≥lg). Two columns; only the right one scrolls. The gallery
 * and the guarantees are sticky on the left because they are reference, not
 * flow. The description is collapsed and the Margin Lab is a drawer, so neither
 * spends fold height until asked for. That is what fits the cost breakdown on
 * one laptop screen.
 *
 * MOBILE ORDER IS A DECISION, NOT A STACK. gallery → title → country → SKU →
 * cost → varieties → logistics → Margin Lab → description → guarantees. Cost
 * lands above the fold on a 390px viewport. The description goes last because
 * on a phone it is reference material, not a decision input.
 *
 * Varieties now sit BELOW the identity/cost row rather than above it: the row
 * is a two-column layout on a laptop and the picker is full-width, so hoisting
 * it above would have put a wide band between the title and the numbers. The
 * trade-off is that changing a variety updates the cost panel above it — which
 * is visible, because that panel is the largest thing on the column.
 */
export function ProductView({ product }: { product: ProductDetail }) {
  const { t, locale } = useI18n();

  const offers = product.offers;
  const [countryCode, setCountryCode] = React.useState(
    () => offers[0]?.countryCode ?? "",
  );
  const offer = offers.find((o) => o.countryCode === countryCode) ?? offers[0];

  const index = React.useMemo(() => buildIndex(offer), [offer]);
  const groups = React.useMemo(
    () => activeGroups(product.varieties, index),
    [product.varieties, index],
  );

  const [selection, setSelection] = React.useState<Record<string, string>>(() =>
    initialSelection(buildIndex(offers[0])),
  );

  const sku = index.byKey.get(canonicalKey(selection));

  // `?? true`: an older API response with the field simply absent (see the
  // ⚠️ RECONCILE note on `ProductDetail.isDropshipping` in `@/lib/catalog`)
  // keeps today's dropshipping-first default instead of silently pushing
  // every product into the Services-unavailable state.
  const isDropshipping = product.isDropshipping ?? true;

  const [labOpen, setLabOpen] = React.useState(false);
  const [tab, setTab] = React.useState<"dropshipping" | "services">(
    isDropshipping ? "dropshipping" : "services",
  );

  const chooseCountry = (code: string) => {
    const next = buildIndex(offers.find((o) => o.countryCode === code));
    // Keep the combination the seller was looking at when the new country
    // stocks it. Switching KWT→QAT should not silently change the colour.
    setSelection((prev) => carrySelection(next, prev));
    setCountryCode(code);
  };

  const choose = (key: string, value: string) =>
    setSelection((prev) => applyChoice(index, prev, key, value));

  if (!offer) {
    return (
      <Empty title={t("product.notFound")} body={t("product.notFoundSub")} />
    );
  }

  const gallery = (
    <ProductGallery
      images={product.images}
      title={product.title}
    />
  );

  /* The identity column: which market, and which exact SKU that resolves to.
     Country label, then the chips on their own line(s), then the SKU field —
     each on its own row, because they are three separate facts, not a grid.
     The country selector is ALWAYS shown (even for one market) — a hidden
     selector reads as "there is no choice"; with one offer it simply shows
     that market. */
  const identity = (
    <div className="flex min-w-[10px] flex-1 basis-[220px] flex-col gap-4">
      <CountryChips
        offers={offers}
        active={offer.countryCode}
        onChoose={chooseCountry}
      />
      <SkuCode code={sku?.code} />
    </div>
  );

  const buyBox = (
    <div className="flex flex-col gap-4">
      {index.entries.length === 0 ? (
        <>
          {identity}
          <Empty title={t("product.noSkus")} body="" compact />
        </>
      ) : (
        <>
          {/* ── Identity beside cost ──────────────────────────────────────────
              The whole row is ONE `flex-wrap`, and that is the entire responsive
              mechanism — no breakpoint, no media query, no container query.

              The cost panel is pinned at a 380px basis and never grows; the
              identity column takes every remaining pixel but declares a 220px
              floor. Wrapping in flex is decided on those BASE sizes, so the
              moment the row cannot seat 220 + 16 + 380 = 616px, the two items
              break onto their own full-width lines — exactly the "if the rest
              space drops under 220px, split them" rule, enforced by the layout
              itself rather than by a width we guessed at.

              This is why it is flex-wrap and not a breakpoint: the panel is
              inside the page's right column, so what matters is the space this
              ROW actually has, not how wide the phone is. It behaves correctly
              at any viewport, and would still behave correctly if this column
              were re-sized tomorrow.

              ONCE WRAPPED IT TAKES THE WHOLE ROW. While the two share a line
              the panel is pinned at 380 and never grows, so it cannot creep
              across the identity column. But on its own line a 380px card
              beside 240px of dead space is just a layout that failed quietly —
              so the same 616px threshold that wraps the row also releases the
              cap. The container query reads THIS ROW's width (the `@container`
              is on the wrapper), so the two decisions can never disagree. ── */}
          <div className="@container/buy">
            <div className="flex flex-wrap items-start gap-4">
              {identity}
              <CostPanel
                offer={offer}
                sku={sku}
                className="min-w-0 max-w-[380px] grow-0 basis-[380px] @max-[616px]/buy:max-w-none @max-[616px]/buy:basis-full"
              />
            </div>
          </div>

          {groups.length > 0 && (
            <VarietyPicker
              groups={groups}
              index={index}
              selection={selection}
              onChoose={choose}
            />
          )}
          <LogisticsStrip offer={offer} sku={sku} />
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-4 sm:px-6">
      <Breadcrumb product={product} />

      {/* ── Title, with the badge BESIDE it rather than stamped on the artwork.
             A label over the photo is retail styling and it covered the one
             thing the frame exists to show; here it reads as a property of the
             product, which is what it is. ── */}
      {/* The badge sits INSIDE the h1, in the text flow, so it trails the last
          word on the same line instead of claiming a row of its own. A flex row
          was the wrong tool: it makes the badge a sibling column that either
          sits far off to the side or drops entirely. As inline content it just
          follows the title the way a word does — and if the title fills the
          line, it wraps with it rather than forcing a separate block. */}
      <h1 className="mt-2 block text-balance font-extrabold leading-tight tracking-tight text-[var(--text-heading)] sm:text-[26px] lg:text-[30px]">
        {product.title}
        {product.badge && (
          <>
            {" "}
            <ProductBadge
              badge={product.badge}
              locale={locale}
              className="relative -top-[2px] align-middle"
            />
          </>
        )}
      </h1>

      {/* ── The page's two columns, decided by AVAILABLE WIDTH, not the device.
             It used to split at `lg` (1024px), which threw both columns onto
             full-width rows while there was still ~950px of usable space — a
             device breakpoint answering a layout question.

             Now each column declares the width below which it stops working:
             the gallery reads fine down to 300px, the decision column needs
             450px (it carries the cost panel and the calculator). `flex-wrap`
             resolves that on the BASE sizes, so the row splits the instant it
             cannot seat 300 + 32 + 450 = 782px, and not one pixel earlier.
             Above that the surplus is shared, which lands at 43/57 on a
             1240px page — the ratio the old grid hard-coded.

             THE GAP IS CONSTANT ON PURPOSE. Making gap-x itself responsive to
             782px would be a feedback loop: a narrower gap would let the row
             fit again, re-widening it, oscillating forever. Only gap-y (which
             cannot affect wrapping) changes. ── */}
      <div className="@container mt-4">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-6">
          {/* ── Left: reference. Sticky only while it IS a column — a sticky
                 full-width band would just pin the gallery over the page. ── */}
          <div className="flex min-w-0 flex-1 basis-[300px] flex-col gap-3 @min-[782px]:sticky @min-[782px]:top-4">
            {gallery}
            <Assurance className="@max-[782px]:hidden" />
          </div>

          {/* ── Right: the decision. ── */}
          <div className="flex min-w-0 flex-1 basis-[450px] flex-col gap-4">
            {/* Description ABOVE the mode tabs: it describes the product,
                which is true in both modes, so sitting under a tab made it
                read as belonging to whichever one was open. Here it is
                context you read before choosing how you want to buy. */}
            <SpecPanel product={product} />

            <ModeTabs value={tab} onChange={setTab} />

            {tab === "dropshipping" ? (
              isDropshipping ? (
                <>
                  {buyBox}
                  {/* 017: the calculator is derived entirely from the SKU's own
                      price figures, so a contact-only SKU (showPrice false)
                      hides it too — otherwise it would leak the exact numbers
                      the price widget was just replaced to hide. */}
                  {sku && sku.showPrice && (
                    <RoiPanel open={labOpen} onToggle={() => setLabOpen((v) => !v)}>
                      <RoiCalculator offer={offer} sku={sku} />
                    </RoiPanel>
                  )}
                  <TipsPanel />
                </>
              ) : (
                <DropshipUnavailable onSwitchToServices={() => setTab("services")} />
              )
            ) : (
              <ServicesPanel
                productSlug={product.slug}
                countryCode={offer.countryCode}
              />
            )}

            <Assurance className="@min-[782px]:hidden" />
          </div>
        </div>
      </div>

      {/* Product structured data. Emitted from the SELECTED country's primary
          SKU so the price and currency in the markup always match what a
          crawler sees rendered — mismatched offers get flagged, not indexed. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd(product, offer.countryCode, locale)),
        }}
      />
    </div>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────────

/**
 * Mode tabs — pill-shaped like the reference, but carrying a real distinction
 * rather than three decorative labels: HOW you buy, not what you look at.
 * "Dropshipping" is the default because it is what most sellers came for.
 */
function ModeTabs({
  value,
  onChange,
}: {
  value: "dropshipping" | "services";
  onChange: (v: "dropshipping" | "services") => void;
}) {
  const { t } = useI18n();
  const tabs = [
    { id: "dropshipping" as const, label: t("product.tabDropshipping") },
    { id: "services" as const, label: t("product.tabServices") },
  ];
  return (
    <div
      role="tablist"
      aria-label={t("product.mode")}
      className="inline-flex w-fit gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-sunken)] p-1"
    >
      {tabs.map((tb) => {
        const on = value === tb.id;
        return (
          <button
            key={tb.id}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(tb.id)}
            className={cn(
              "rounded-full px-4 py-1.5 text-[12.5px] font-bold transition",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
              on
                ? "bg-[image:var(--brand-grad)] text-[var(--text-on-brand)] shadow-[var(--shadow-xs)]"
                : "text-[var(--text-body)] hover:text-[var(--brand)]",
            )}
          >
            {tb.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Replacement panel for the Dropshipping tab on a services-only product
 * (`product.isDropshipping === false`). The tab stays selectable (per spec —
 * it is not disabled), it just doesn't render `buyBox`/`RoiPanel`/`TipsPanel`
 * for a product with no dropshipping SKUs to show.
 */
function DropshipUnavailable({
  onSwitchToServices,
}: {
  onSwitchToServices: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-5 py-6">
      <p className="text-[14px] font-bold text-[var(--text-heading)]">
        {t("product.dropshipUnavailableTitle")}
      </p>
      <p className="max-w-[48ch] text-[12.5px] text-[var(--text-body)]">
        {t("product.dropshipUnavailableBody")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onSwitchToServices}
          className="rounded-[var(--radius-xs)] bg-[image:var(--brand-grad)] px-4 py-2 text-[12.5px] font-bold text-[var(--text-on-brand)] shadow-[var(--shadow-brand)] transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
        >
          {t("product.switchToServices")}
        </button>
        <a
          href={`tel:${MANAGER_PHONE.replace(/\s/g, "")}`}
          dir="ltr"
          className="text-[12.5px] font-bold text-[var(--brand)] underline decoration-[var(--brand)]/40 underline-offset-2 hover:decoration-[var(--brand)]"
        >
          {MANAGER_PHONE}
        </a>
      </div>
    </div>
  );
}

/**
 * ROI Calculator shell.
 *
 * The trigger lives INSIDE the panel — header and body are one bordered
 * container that grows, not a button with a separate box appearing beneath it.
 * The previous split read as two unrelated widgets that happened to be stacked.
 *
 * The idle state advertises itself: a slow sheen across the header and a gentle
 * tick on the calculator icon, because a calculator nobody opens is dead
 * weight. Both stop the moment it is open — motion beside numbers someone is
 * reading is noise, not invitation — and both are dropped entirely under
 * prefers-reduced-motion.
 */
function RoiPanel({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border bg-[var(--surface)] transition-colors",
        open
          ? "border-[var(--brand)]"
          : "border-[var(--border)] hover:border-[var(--brand)]",
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="roi-calculator"
        className="relative flex w-full items-center gap-3 overflow-hidden px-4 py-3 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]"
      >
        {!open && <span className="cs-roi-sheen" aria-hidden="true" />}
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[image:linear-gradient(140deg,var(--color-accent-300)_0%,var(--color-accent-500)_100%)] text-[var(--color-accent-950)] shadow-[0_3px_12px_-3px_var(--color-accent-500)] ring-1 ring-inset ring-white/40"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={cn("h-5 w-5", !open && "cs-roi-icon")}
          >
            <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
            <path d="M8 6.5h8" />
            <path d="M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h3.5" />
          </svg>
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="block text-[13.5px] font-extrabold text-[var(--text-heading)]">
            {t("product.lab")}
          </span>
          <span className="block truncate text-[11.5px] text-[var(--text-body)]/75">
            {t("product.labSub")}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "relative shrink-0 rounded-full border border-[var(--border)] p-1 text-[var(--brand)] transition-transform duration-300",
            open && "rotate-180",
          )}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      <Collapse open={open} id="roi-calculator">
        <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-4 py-3.5">
          {children}
        </div>
      </Collapse>
    </section>
  );
}

/**
 * Country chips. Short ISO codes only — a row of full country names does not
 * fit, and the code is what a seller recognises on a SKU anyway. The selected
 * market carries a check in the secondary (accent) colour instead of a flag:
 * the flag was decoration, the check is state — it says "this is the one".
 */
function CountryChips({
  offers,
  active,
  onChoose,
}: {
  offers: ProductDetail["offers"];
  active: string;
  onChoose: (code: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div>
      <p className="flex items-center gap-1.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
        {t("product.sellIn")}
        <InfoTip text={t("product.sellInHint")} placement="bottom" />
      </p>
      <div role="tablist" aria-label={t("product.sellIn")} className="flex flex-wrap gap-1">
        {offers.map((o) => {
          const on = o.countryCode === active;
          return (
            <button
              key={o.countryCode}
              role="tab"
              aria-selected={on}
              type="button"
              onClick={() => onChoose(o.countryCode)}
              title={o.countryName}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[12px] font-bold tracking-wide transition",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                on
                  ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-on-brand)] shadow-[var(--shadow-xs)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]",
              )}
            >
              {on && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="h-3 w-3 text-[var(--color-accent-400)]"
                >
                  <path d="m5 13 4 4L19 7" />
                </svg>
              )}
              {o.countryCode}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The SKU code — the string a seller puts in an order.
 *
 * The copy control lives INSIDE the field, welded to its trailing edge, rather
 * than as a separate button beside it: one object to read and act on, half the
 * horizontal footprint. Icon-only (the label was redundant next to a field that
 * obviously holds a code), and it flips to a success check on copy.
 */
function SkuCode({ code }: { code: string | undefined }) {
  const { t } = useI18n();
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard is permission-gated and fails on insecure origins. The code
      // is selectable text either way, so a silent no-op is the right
      // degradation — an error toast here would be noise.
    }
  };

  return (
    <div>
      <p className="pb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
        {t("product.skuCode")}
      </p>
      <div className="relative">
        <code className="block min-w-0 truncate rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface-sunken)] py-2 pe-11 ps-3 font-mono text-[12.5px] tracking-wide text-[var(--text-heading)]">
          {code ?? "—"}
        </code>
        <button
          type="button"
          onClick={copy}
          disabled={!code}
          aria-label={copied ? t("product.copied") : t("product.copy")}
          className={cn(
            "absolute end-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-[var(--radius-xs)] transition disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
            copied
              ? "text-[var(--color-success)]"
              : "text-[var(--text-body)]/70 hover:bg-[var(--surface)] hover:text-[var(--brand)]",
          )}
        >
          {copied ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="h-4 w-4 cs-copy-pop"
            >
              <path d="m5 13 4 4L19 7" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="h-4 w-4"
            >
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15V5a2 2 0 0 1 2-2h10" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}

function Breadcrumb({ product }: { product: ProductDetail }) {
  const { t } = useI18n();
  return (
    <nav aria-label="Breadcrumb" className="text-[11.5px] text-[var(--text-faint)]">
      <ol className="flex flex-wrap items-center gap-1.5">
        <li>
          <Link href="/" className="hover:text-[var(--brand)]">
            {t("nav.home")}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li>
          <Link href="/all-products" className="hover:text-[var(--brand)]">
            {t("product.breadcrumb")}
          </Link>
        </li>
        {product.categorySlug && product.categoryName && (
          <>
            <li aria-hidden="true">/</li>
            <li>
              <Link
                href={`/category/${product.categorySlug}`}
                className="hover:text-[var(--brand)]"
              >
                {product.categoryName}
              </Link>
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

function Empty({
  title,
  body,
  compact,
}: {
  title: string;
  body: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] text-center",
        compact ? "px-4 py-6" : "px-6 py-16",
      )}
    >
      <p className="text-[14px] font-bold text-[var(--text-heading)]">{title}</p>
      {body && (
        <p className="mt-1 text-[12.5px] text-[var(--text-faint)]">{body}</p>
      )}
      {!compact && (
        <Link
          href="/all-products"
          className="mt-4 inline-block rounded-[var(--radius-xs)] bg-[var(--brand)] px-4 py-2 text-[12.5px] font-semibold text-[var(--text-on-brand)]"
        >
          {t("product.browseAll")}
        </Link>
      )}
    </div>
  );
}

/**
 * schema.org Product with one Offer per selling country.
 *
 * `priceCurrency` differs per offer, which is exactly what AggregateOffer is
 * for — a single price with three currencies attached would be invalid markup,
 * and Google drops the whole block rather than guessing.
 */
function jsonLd(product: ProductDetail, activeCode: string, locale: string) {
  const offers = product.offers
    .map((o) => {
      // 017: a contact-only SKU (showPrice false) must not leak its price
      // into structured data either — the whole point of the flag is that no
      // number for it appears anywhere on the page, markup included.
      const priced = o.skus.filter((s) => s.inStock && s.showPrice);
      if (priced.length === 0) return null;
      const amounts = priced.map((s) => Number(s.costToDoor.amount));
      return {
        "@type": "AggregateOffer",
        priceCurrency: o.currencyCode,
        lowPrice: Math.min(...amounts).toFixed(2),
        highPrice: Math.max(...amounts).toFixed(2),
        offerCount: priced.length,
        availability: "https://schema.org/InStock",
        eligibleRegion: { "@type": "Country", name: o.countryName },
      };
    })
    .filter(Boolean);

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    // Stable identity + canonical URL. Without these the markup describes a
    // product that, as far as an engine is concerned, exists nowhere — it
    // cannot be tied to the page, to the breadcrumb, or to the seller.
    "@id": `${SITE.url}/product/${product.slug}#product`,
    url: `${SITE.url}/product/${product.slug}`,
    name: product.title,
    description: product.description ? stripHtml(product.description) : undefined,
    image: product.images.length ? product.images : undefined,
    sku: product.offers
      .find((o) => o.countryCode === activeCode)
      ?.skus[0]?.code,
    category: product.categoryName ?? undefined,
    inLanguage: locale,
    // The catalog operator, referenced rather than restated — same entity as
    // the marketing site's Organization node, on the apex domain.
    seller: orgRef,
    offers: offers.length === 1 ? offers[0] : offers.length ? offers : undefined,
  };
}
