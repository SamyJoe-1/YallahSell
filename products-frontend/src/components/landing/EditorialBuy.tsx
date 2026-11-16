"use client";

import * as React from "react";
import { formatMoney } from "@/lib/catalog";
import { currencyLabel } from "@/lib/currency";
import type { LandingPage, LandingSku } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import {
  applyChoiceAvailable,
  canonicalKey,
  indexOf,
  initialSelection,
  isAvailable,
} from "@/lib/variants";
import { FlyerForm } from "./FlyerForm";

/**
 * The editorial template's only client island.
 *
 * It owns the size selection, because that one choice moves the price, the
 * sticky bar and the SKU the form will submit. Everything else on the page —
 * hero, note pyramid, story, facts, footer — is server-rendered and arrives
 * here as `middle`, so the editorial content between the price and the form
 * costs no JavaScript at all. Same composition trick the card template uses.
 *
 * THE PICKER IS THE THIRD CONSUMER OF `lib/variants`. It looks nothing like
 * the card template's swatch rail or its chip row — underlined text, no
 * pills, no borders — but the resolution rules underneath are byte-identical,
 * because they are the shared engine rather than a per-template
 * reimplementation. A sold-out size is dimmed and struck, never hidden.
 *
 * THE FORM IS `FlyerForm`, NOT A THIRD COPY. It is already the minimal one,
 * and `.lp-ed` repoints the shared form tokens (`--lp-card`, `--lp-line`,
 * radius) at the ink palette in CSS — so one component renders in ink here
 * and on white elsewhere. A third form would have meant a third copy of the
 * idempotency and validation logic, which is exactly how one of them quietly
 * stops being correct.
 */
export function EditorialBuy({
  page,
  copy,
  middle,
}: {
  page: LandingPage;
  copy: LandingCopy;
  middle: React.ReactNode;
}) {
  const index = React.useMemo(() => indexOf(page.skus), [page.skus]);
  const [selection, setSelection] = React.useState<Record<string, string>>(() =>
    initialSelection(index),
  );

  const sku: LandingSku | undefined =
    index.byKey.get(canonicalKey(selection)) ?? page.skus[0];
  const axis = page.varieties[0];

  const money = (m: NonNullable<LandingSku["price"]>) => formatMoney(m, page.locale);
  const price = sku?.price;

  return (
    <>
      <section className="lp-ed-field" data-ground="ink">
        <div className="lp-ed-inner">
          {axis ? (
            <div className="lp-ed-axis" role="group" aria-label={axis.label}>
              {axis.values.map((v) => {
                const out = !isAvailable(index, selection, axis.key, v.value);
                return (
                  <button
                    key={v.value}
                    type="button"
                    className="lp-ed-opt"
                    aria-pressed={selection[axis.key] === v.value}
                    data-out={out ? "1" : undefined}
                    title={out ? `${v.label} — ${copy.outOfStock}` : v.label}
                    // Not `disabled`: an unreachable value is still legitimate
                    // to click, and the engine repairs around it.
                    onClick={() =>
                      setSelection((s) => applyChoiceAvailable(index, s, axis.key, v.value))
                    }
                  >
                    {v.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <p className="lp-ed-price" style={{ marginTop: axis ? 26 : 0 }}>
            {price ? (
              <>
                <span>{priceNumeral(price, page.locale)}</span>
                <small>{currencyLabel(price.currencyCode, price.currencySymbol, page.locale)}</small>
              </>
            ) : null}
          </p>

          {sku && !sku.inStock ? (
            <p className="lp-ed-lede" style={{ marginTop: 12 }}>
              {copy.outOfStock}
            </p>
          ) : null}

          {/* A plain anchor, not a scroll handler — works before hydration
              and costs nothing. Same lesson as the flyer template. */}
          <a
            href="#lp-order"
            className="lp-submit"
            style={{ marginTop: 26, textDecoration: "none" }}
          >
            {copy.barCta}
          </a>
        </div>
      </section>

      {middle}

      <section className="lp-ed-field" data-ground="ink" style={{ paddingTop: 0 }}>
        <div className="lp-ed-inner">
          <FlyerForm page={page} copy={copy} sku={sku} />
        </div>
      </section>

      {page.flags.stickyBar ? (
        <div className="lp-bar">
          <div className="lp-bar-in">
            <span className="lp-bar-price">
              <b>{price ? money(price) : ""}</b>
              {page.freeShipping ? <span>{copy.barNote}</span> : null}
            </span>
            <a
              href="#lp-order"
              className="lp-bar-cta"
              style={{ textDecoration: "none" }}
            >
              {copy.barCta}
            </a>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * The numeral alone, for the split price treatment.
 *
 * NOT scraped out of `formatMoney`'s output. The obvious-looking
 * `.replace(/[^\d٠-٩.,٫\s]/g, "")` is a trap: the Saudi symbol is "ر.س", so
 * stripping its letters leaves the period behind and the page renders
 * "٥٤٠ ." — which is what it did until this was fixed. Formatting the number
 * directly is both correct and cheaper.
 *
 * The options mirror `formatMoney` exactly so the big numeral and the sticky
 * bar can never disagree about how many decimals a price has.
 */
function priceNumeral(m: LandingSku["price"], locale: "ar" | "en"): string {
  const n = Number(m.amount);
  return new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-US", {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}
