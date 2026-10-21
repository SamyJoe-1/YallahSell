"use client";

import * as React from "react";
import { formatMoney, type Money } from "@/lib/catalog";
import type { LandingOffer } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import { localeDigits } from "@/lib/text";
import { offerSaving } from "./order-client";

/**
 * The quantity-offer ladder (083) — "1 piece 199 · 2 pieces 349 · 3 pieces 449".
 *
 * Replaces the plain quantity select whenever the page carries offers. Radio
 * cards and not a dropdown, because the whole point is that the customer SEES
 * the cheaper-per-piece bundle before deciding; a select hides exactly that.
 * Shared by the card and flyer/editorial forms, so the two can never show a
 * ladder that prices differently from each other (or from the server).
 */
export function OfferPicker({
  unit,
  offers,
  qty,
  onQty,
  copy,
  locale,
}: {
  unit: Money;
  offers: LandingOffer[];
  qty: number;
  onQty: (n: number) => void;
  copy: LandingCopy;
  locale: "ar" | "en";
}) {
  const rungs: Array<LandingOffer & { saving: Money | null }> = [
    { qty: 1, total: unit.amount, label: null, saving: null },
    ...offers.map((o) => ({ ...o, saving: offerSaving(unit, o) })),
  ];
  const best = rungs.length > 1 ? rungs[rungs.length - 1].qty : null;

  return (
    <div className="lp-f">
      <span className="lp-legend" id="lp-offer-label">
        {copy.offerTitle}
      </span>
      <div className="lp-offers" role="radiogroup" aria-labelledby="lp-offer-label">
        {rungs.map((r) => {
          const tag = r.label || (r.qty === best ? copy.bestValue : null);
          return (
            <label className="lp-offer" key={r.qty} data-on={qty === r.qty ? "1" : undefined}>
              <input
                type="radio"
                name="offer"
                value={r.qty}
                checked={qty === r.qty}
                onChange={() => onQty(r.qty)}
              />
              <span className="lp-offer-q">
                {r.qty === 1 ? copy.onePiece : copy.pieces.replace("{n}", localeDigits(r.qty, locale))}
              </span>
              <span className="lp-offer-p lp-num">
                {formatMoney({ ...unit, amount: r.total }, locale)}
                {r.saving ? (
                  <small>
                    {copy.save} {formatMoney(r.saving, locale)}
                  </small>
                ) : null}
              </span>
              {tag ? <span className="lp-offer-tag">{tag}</span> : null}
            </label>
          );
        })}
      </div>
    </div>
  );
}
