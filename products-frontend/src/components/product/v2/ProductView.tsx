"use client";

import * as React from "react";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { formatMoney, type ProductDetail } from "@/lib/catalog";
import { stripHtml } from "@/lib/text";
import {
  activeGroups,
  applyChoice,
  buildIndex,
  canonicalKey,
  carrySelection,
  initialSelection,
} from "@/lib/variants";
import { ProductGallery } from "./ProductGallery";
import { VarietyRows, CountryChip } from "./VarietyPicker";
import { PriceBlock, LogisticsRow } from "./CostPanel";
import { RoiCalculator } from "./RoiCalculator";
import { ServicesPanel, MANAGER_PHONE } from "./ServicesPanel";
import { TipsBody, TipsIcon } from "./TipsPanel";
import { InfoTip } from "./InfoTip";
import { ProductBadge } from "@/lib/badges";
import { SpecPanel } from "./SpecPanel";
import { Sheet, SheetBody, SheetDisclosure, Row } from "./Sheet";

/**
 * Product detail — orchestrator (v2).
 *
 * WHAT THIS PAGE IS. A supply sheet for a seller who will resell on their own
 * store. There is no cart, no quantity stepper and no "Buy now", because the
 * visitor is not the end customer and never will be. The decision being
 * supported is "can I make money on this SKU, in this country", so the page is
 * organised around cost, stock and logistics — not around desire.
 *
 * WHAT CHANGED FROM v1, AND WHY. v1 was correct about the information and wrong
 * about the container. Every block was an independent rounded panel — cost
 * card, varieties block, logistics card, calculator card, tips card, about card
 * — which is simultaneously the most generic look in this category and the most
 * space-expensive way to lay out dense facts. Two goals that sound opposed
 * ("look like nobody else" and "fit everything above the fold") turn out to
 * have one shared answer: stop drawing boxes. So the right column is now ONE
 * sheet of labelled rows, and the page is both distinctive and ~30% shorter.
 *
 * The identity that replaces the boxes costs no height: a brand→accent spine
 * down the sheet's inline-start edge, a rule under the headline figure, and
 * underlined tab-chips instead of filled pills.
 *
 * WHY EVERYTHING IS LOCAL STATE. All offers and all their SKUs arrived in the
 * single product payload (≤6 countries × ≤ a few dozen SKUs — small). Switching
 * the country chip therefore repaints price, currency, SKU code, logistics and
 * the calculator in the SAME FRAME: no refetch, no spinner, no URL change, no
 * loading skeleton. A seller comparing four countries does it at the speed of
 * thought, and the server sees one request for the whole session.
 *
 * FOLD DISCIPLINE. Two columns; only the right one scrolls. The gallery and the
 * guarantees are sticky on the left because they are reference, not flow. The
 * description is clamped and the calculator and tips are rows that open, so
 * none of them spends fold height until asked for.
 *
 * MOBILE ORDER IS A DECISION, NOT A STACK. gallery → title → description →
 * market → SKU → varieties → price → logistics → calculator → tips →
 * guarantees. The price lands above the fold on a 390px viewport because
 * everything above it is now four short rows instead of two cards.
 */
export function ProductView({ product }: { product: ProductDetail }) {
  const { t, locale } = useI18n();

  // Private merchant link: the payload carries only THIS merchant's SKUs per
  // country, so a country he holds no stock in arrives with zero SKUs. Defaulting
  // to it (offers[0]) printed "no stock configured" beside stock he really has
  // in another market. Offer only the countries that have his SKUs.
  const offers = React.useMemo(() => {
    if (product.privateView !== true) return product.offers;
    const stocked = product.offers.filter((o) => o.skus.length > 0);
    return stocked.length > 0 ? stocked : product.offers;
  }, [product.offers, product.privateView]);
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

  // `?? true`: an older API response with the field absent keeps today's
  // dropshipping-first default instead of silently pushing every product
  // into the Services-unavailable state.
  const isDropshipping = product.isDropshipping ?? true;

  const [labOpen, setLabOpen] = React.useState(false);
  const [tipsOpen, setTipsOpen] = React.useState(false);
  // Unlisted `/p/<token>/<slug>` page: the ONLY tab is "information" (the
  // merchant's own SKUs). The public page never sees it.
  const privateView = product.privateView === true;
  const [tab, setTab] = React.useState<"dropshipping" | "services" | "information">(
    privateView ? "information" : isDropshipping ? "dropshipping" : "services",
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
      <div className="mx-auto w-full max-w-[1240px] px-4 py-16 sm:px-6">
        <Empty title={t("product.notFound")} body={t("product.notFoundSub")} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-4 sm:px-6">
      <Breadcrumb product={product} />

      {/* ── Title, with the badge BESIDE it rather than stamped on the artwork.
             A label over the photo is retail styling and it covered the one
             thing the frame exists to show; here it reads as a property of the
             product, which is what it is.

             The badge sits INSIDE the h1, in the text flow, so it trails the
             last word on the same line instead of claiming a row of its own. As
             inline content it just follows the title the way a word does — and
             if the title fills the line, it wraps with it. ── */}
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
             Each column declares the width below which it stops working: the
             gallery reads fine down to 300px, the decision column needs 450px.
             `flex-wrap` resolves that on the BASE sizes, so the row splits the
             instant it cannot seat 300 + 32 + 450 = 782px, and not one pixel
             earlier. Above that the surplus is shared, which lands at 43/57 on
             a 1240px page.

             THE GAP IS CONSTANT ON PURPOSE. Making gap-x itself responsive to
             782px would be a feedback loop: a narrower gap would let the row
             fit again, re-widening it, oscillating forever. Only gap-y (which
             cannot affect wrapping) changes. ── */}
      <div className="@container mt-3">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-5">
          {/* ── Left: reference. Sticky only while it IS a column — a sticky
                 full-width band would just pin the gallery over the page. ── */}
          {/* No width cap here any more. It was added when the sheet was much
              shorter than the gallery, to stop a square picture standing ~170px
              taller than the whole decision column. Two changes removed the
              need: the cost band grew back into the space it had over-saved,
              and the thumbnail rail moved BESIDE the stage — which converts
              ~64px of the column's width into a shorter square. The two columns
              now land within ~70px of each other with the gallery at its full
              size, which is the right trade: the picture is the left column's
              entire job. */}
          <div className="flex min-w-0 flex-1 basis-[300px] flex-col gap-2.5 @min-[782px]:sticky @min-[782px]:top-4">
            <ProductGallery images={product.images} title={product.title} />
          </div>

          {/* ── Right: the decision. One sheet, and the prose above it. ── */}
          <div className="flex min-w-0 flex-1 basis-[450px] flex-col gap-3">
            {/* Description ABOVE the sheet: it describes the product, which is
                true in both modes, so sitting inside a tab made it read as
                belonging to whichever one was open. */}
            <SpecPanel product={product} />

            <Sheet>
              <ModeTabs value={tab} onChange={setTab} privateView={privateView} />

              <SheetBody
                id="product-mode-panel"
                role="tabpanel"
                aria-labelledby={`product-mode-${tab}`}
              >
                {tab === "information" ? (
                  <>
                    {/* COPY of the Dropshipping body, fed the merchant's own
                        SKUs. Differences: cost band has no fee / floor /
                        commission (PriceBlock `info`), no ROI calculator, and
                        a total-stock row. */}
                    <Row
                      label={t("product.market")}
                      hint={
                        <InfoTip
                          text={t("product.sellInHint")}
                          placement="bottom"
                        />
                      }
                    >
                      <div
                        role="group"
                        aria-label={t("product.sellIn")}
                        className="flex flex-wrap gap-1.5"
                      >
                        {offers.map((o) => (
                          <CountryChip
                            key={o.countryCode}
                            code={o.countryCode}
                            name={o.countryName}
                            selected={o.countryCode === offer.countryCode}
                            onSelect={() => chooseCountry(o.countryCode)}
                          />
                        ))}
                      </div>
                    </Row>

                    {index.entries.length === 0 ? (
                      <Row label={t("product.availability")}>
                        <p className="text-[12.5px] font-semibold text-[var(--text-body)]">
                          {t("product.noSkus")}
                        </p>
                      </Row>
                    ) : (
                      <>
                        <SkuRow code={sku?.code} />

                        <VarietyRows
                          groups={groups}
                          index={index}
                          selection={selection}
                          onChoose={choose}
                        />

                        <PriceBlock offer={offer} sku={sku} info />
                        <LogisticsRow offer={offer} sku={sku} />

                        {sku?.upSellPrice && (
                          <Row label={t("product.infoUpSell")}>
                            <span className="text-[12.5px] font-bold tabular-nums text-[var(--text-heading)]">
                              {formatMoney(sku.upSellPrice, locale, { round: true })}
                            </span>
                          </Row>
                        )}

                        {sku?.crossSells && sku.crossSells.length > 0 && (
                          <Row label={t("product.infoCrossSell")}>
                            <ul className="flex flex-col gap-1 text-[12.5px]">
                              {sku.crossSells.map((c) => (
                                <li key={c.code} className="flex items-center justify-between gap-3">
                                  <code dir="ltr" className="font-mono">{c.code}</code>
                                  <span className="font-bold tabular-nums text-[var(--text-heading)]">
                                    {formatMoney(c.unitPrice, locale, { round: true })}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </Row>
                        )}

                        <SheetDisclosure
                          id="product-tips"
                          icon={TipsIcon}
                          title={t("product.tips")}
                          sub={t("product.tipsSub")}
                          tone="accent"
                          open={tipsOpen}
                          onToggle={() => setTipsOpen((v) => !v)}
                        >
                          <TipsBody />
                        </SheetDisclosure>
                      </>
                    )}
                  </>
                ) : tab === "dropshipping" ? (
                  !isDropshipping ? (
                    <DropshipUnavailable
                      onSwitchToServices={() => setTab("services")}
                    />
                  ) : (
                  <>
                    {/* The market selector is ALWAYS shown (even for one
                        market) — a hidden selector reads as "there is no
                        choice"; with one offer it simply shows that market. */}
                    <Row
                      label={t("product.market")}
                      hint={
                        <InfoTip
                          text={t("product.sellInHint")}
                          placement="bottom"
                        />
                      }
                    >
                      <div
                        role="group"
                        aria-label={t("product.sellIn")}
                        className="flex flex-wrap gap-1.5"
                      >
                        {offers.map((o) => (
                          <CountryChip
                            key={o.countryCode}
                            code={o.countryCode}
                            name={o.countryName}
                            selected={o.countryCode === offer.countryCode}
                            onSelect={() => chooseCountry(o.countryCode)}
                          />
                        ))}
                      </div>
                    </Row>

                    {index.entries.length === 0 ? (
                      <Row label={t("product.availability")}>
                        <p className="text-[12.5px] font-semibold text-[var(--text-body)]">
                          {t("product.noSkus")}
                        </p>
                      </Row>
                    ) : (
                      <>
                        <SkuRow code={sku?.code} />

                        <VarietyRows
                          groups={groups}
                          index={index}
                          selection={selection}
                          onChoose={choose}
                        />

                        <PriceBlock offer={offer} sku={sku} />
                        <LogisticsRow offer={offer} sku={sku} />

                        {/* 017: the calculator is derived entirely from the
                            SKU's own price figures, so a contact-only SKU
                            (showPrice false) hides it too — otherwise it
                            would leak the exact numbers the price row was
                            just replaced to hide. */}
                        {sku && sku.showPrice && (
                          <SheetDisclosure
                            id="roi-calculator"
                            icon={CalculatorIcon}
                            title={t("product.lab")}
                            sub={t("product.labSub")}
                            open={labOpen}
                            onToggle={() => setLabOpen((v) => !v)}
                          >
                            <RoiCalculator offer={offer} sku={sku} />
                          </SheetDisclosure>
                        )}

                        <SheetDisclosure
                          id="product-tips"
                          icon={TipsIcon}
                          title={t("product.tips")}
                          sub={t("product.tipsSub")}
                          tone="accent"
                          open={tipsOpen}
                          onToggle={() => setTipsOpen((v) => !v)}
                        >
                          <TipsBody />
                        </SheetDisclosure>
                      </>
                    )}
                  </>
                  )
                ) : (
                  <ServicesPanel
                    productSlug={product.slug}
                    countryCode={offer.countryCode}
                  />
                )}
              </SheetBody>
            </Sheet>
          </div>
        </div>
      </div>

      {/* Product structured data. Emitted from the SELECTED country's primary
          SKU so the price and currency in the markup always match what a
          crawler sees rendered — mismatched offers get flagged, not indexed. */}
      {!privateView && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd(product, offer.countryCode, locale)),
          }}
        />
      )}
    </div>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────────

/**
 * Mode tabs, welded to the top edge of the sheet.
 *
 * v1 used the pill-shaped segmented control this whole category uses: a
 * rounded-full track with a filled blue thumb, floating on its own line above
 * the content. Small, but directly under the title, so it carried a lot of
 * visual memory for its size — and it cost a full row plus a gap.
 *
 * These are file tabs instead. The active one shares the sheet's surface and
 * punches through the strip's bottom border (`-mb-px` over a surface-coloured
 * bottom border), so it reads as the front page of the sheet rather than as a
 * switch that happens to sit above it. The 2px brand rule on its top edge is
 * the same mark as the rule under the price figure. It also costs no row of its
 * own: it IS the sheet's header.
 */
function ModeTabs({
  value,
  onChange,
  privateView,
}: {
  value: "dropshipping" | "services" | "information";
  onChange: (v: "dropshipping" | "services" | "information") => void;
  privateView: boolean;
}) {
  const { t } = useI18n();
  const tabs = privateView
    ? [{ id: "information" as const, label: t("product.tabInformation") }]
    : [
        { id: "dropshipping" as const, label: t("product.tabDropshipping") },
        { id: "services" as const, label: t("product.tabServices") },
      ];
  return (
    <div
      role="tablist"
      aria-label={t("product.mode")}
      className="flex border-b border-[var(--border)] bg-[var(--surface-sunken)]"
    >
      {tabs.map((tb) => {
        const on = value === tb.id;
        return (
          <button
            key={tb.id}
            id={`product-mode-${tb.id}`}
            role="tab"
            type="button"
            aria-selected={on}
            aria-controls="product-mode-panel"
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(tb.id)}
            className={cn(
              "relative -mb-px border-b px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.11em] transition-colors",
              "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]",
              on
                ? "border-b-[var(--surface)] bg-[var(--surface)] text-[var(--text-heading)]"
                : "border-b-transparent text-[var(--text-faint)] hover:text-[var(--brand)]",
            )}
          >
            {on && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px] bg-[image:var(--brand-grad)]"
              />
            )}
            {tb.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Replaces the Dropshipping tab's entire body for a Services-only product
 * (`isDropshipping === false`). The tab stays selectable — this is what
 * selecting it shows — rather than being disabled, so a seller who reaches it
 * by habit gets a clear reason and a way out instead of an empty sheet.
 */
function DropshipUnavailable({
  onSwitchToServices,
}: {
  onSwitchToServices: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-start gap-3 px-1 py-2">
      <p className="text-[13.5px] font-bold text-[var(--text-heading)]">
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
 * The SKU code — the string a seller puts in an order.
 *
 * The field is sized to its content rather than stretched across the row: it is
 * a short token, and a full-width input-shaped box implied it was editable.
 * `dir="ltr"` because SKU codes are latin even when the page is Arabic.
 */
function SkuRow({ code }: { code: string | undefined }) {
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
    <Row label={t("product.skuCode")}>
      {/* The copy control lives INSIDE the field, welded to its trailing
          edge, rather than as a separate button beside it — one object to
          read and act on, half the horizontal footprint. That is the ONLY
          thing borrowed from v1: v1's field is full-width because its column
          has nothing else in it. This row's column is the sheet's shared
          value gutter, so the field stays sized to the CODE — `inline-block`,
          not `block` — and does not inherit that column's full width. */}
      {/* `dir="ltr"` on the wrapper too, not just the <code>: the copy button is
          positioned with `end-1`, which resolves to the LEFT under the page's
          RTL direction — putting it on the opposite side from the `pe-9` gap the
          code reserves for it, so it lands on top of the (always-LTR) SKU text.
          Forcing the whole control LTR keeps the button welded to the code's
          trailing edge in every locale. */}
      <div dir="ltr" className="relative inline-block max-w-full align-top">
        <code
          dir="ltr"
          className="block max-w-full truncate rounded-[var(--radius-xs)] bg-[var(--surface-sunken)] py-1.5 pe-9 ps-2.5 font-mono text-[12.5px] tracking-wide text-[var(--text-heading)]"
        >
          {code ?? "—"}
        </code>
        <button
          type="button"
          onClick={copy}
          disabled={!code}
          aria-label={copied ? t("product.copied") : t("product.copy")}
          className={cn(
            "absolute end-1 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-[var(--radius-xs)] transition disabled:opacity-40",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
            copied
              ? "text-[var(--color-success)]"
              : "text-[var(--text-faint)] hover:bg-[var(--surface)] hover:text-[var(--brand)]",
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
              className="h-3.5 w-3.5 cs-copy-pop"
            >
              <path d="m5 13 4 4L19 7" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="h-3.5 w-3.5"
            >
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15V5a2 2 0 0 1 2-2h10" />
            </svg>
          )}
        </button>
      </div>
    </Row>
  );
}

const CalculatorIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-3.5 w-3.5"
  >
    <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
    <path d="M8 6.5h8" />
    <path d="M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h3.5" />
  </svg>
);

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

function Empty({ title, body }: { title: string; body: string }) {
  const { t } = useI18n();
  return (
    <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-6 py-16 text-center">
      <p className="text-[14px] font-bold text-[var(--text-heading)]">{title}</p>
      {body && <p className="mt-1 text-[12.5px] text-[var(--text-faint)]">{body}</p>}
      <Link
        href="/all-products"
        className="mt-4 inline-block rounded-[var(--radius-xs)] bg-[var(--brand)] px-4 py-2 text-[12.5px] font-semibold text-[var(--text-on-brand)]"
      >
        {t("product.browseAll")}
      </Link>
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
    name: product.title,
    description: product.description ? stripHtml(product.description) : undefined,
    image: product.images.length ? product.images : undefined,
    sku: product.offers
      .find((o) => o.countryCode === activeCode)
      ?.skus[0]?.code,
    category: product.categoryName ?? undefined,
    inLanguage: locale,
    offers: offers.length === 1 ? offers[0] : offers.length ? offers : undefined,
  };
}
