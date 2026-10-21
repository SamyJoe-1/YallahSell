import { Prisma } from '../prisma/catalog/generated';

/**
 * Quantity offers (083) — "1 for 199 · 2 for 349 · 3 for 449".
 *
 * ONE module for the two places that must agree to the cent: the editor's save
 * (what the seller promised in his ad) and the public order (what the customer
 * is charged at the door). A second, slightly different copy of `totalFor` is
 * how a page advertises 349 and an order lands at 398.
 */

export interface LandingOffer {
  qty: number;
  /** The whole bundle's price, two decimals. */
  total: string;
  label: string | null;
}

export class OfferError extends Error {}

/** Max rungs on one page. More than five is a price list, not an offer. */
export const MAX_OFFERS = 5;

/**
 * Tolerant read of the JSON column. A malformed rung is dropped rather than
 * thrown: this runs on the PUBLIC render path, and one bad rung must not take
 * a page with live ad traffic down. Writes are strict — see `assertOffers`.
 */
export function readOffers(raw: unknown): LandingOffer[] {
  if (!Array.isArray(raw)) return [];
  const out: LandingOffer[] = [];
  for (const r of raw as Array<Record<string, unknown>>) {
    if (!r || typeof r !== 'object') continue;
    const qty = Number(r.qty);
    const total = typeof r.total === 'string' ? r.total : String(r.total ?? '');
    if (!Number.isInteger(qty) || qty < 2 || !/^\d+(\.\d{1,2})?$/.test(total)) continue;
    out.push({
      qty,
      total: new Prisma.Decimal(total).toFixed(2),
      label: typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 30) : null,
    });
  }
  return out.sort((a, b) => a.qty - b.qty);
}

/**
 * Validate a ladder against the page's priced SKUs.
 *
 * The rules, and why each one exists:
 *   • ONE UNIT PRICE across the page. `total` is a fixed bundle figure; with
 *     varieties at different prices "2 for 349" has no single meaning, and
 *     inventing a scaling rule would charge a customer something the ad never
 *     said. The seller prices his varieties equally, or runs no ladder.
 *   • A REAL DISCOUNT: `total < unit × qty`. A rung that costs the same or more
 *     than buying singly is a page publishing a fake deal.
 *   • ABOVE THE FLOOR per piece. The order path (`setPrimaryTotal`) refuses a
 *     drop-shipping total under floor × qty; catching it here means the seller
 *     hears it in the editor, not his customer at the submit button.
 *   • MONOTONE: a bigger bundle costs more in total. Otherwise rung 3 is
 *     cheaper than rung 2 and nobody buys rung 2 — a typo, every time.
 */
export function assertOffers(
  input: Array<{ qty: number; total: string; label?: string | null }> | undefined,
  unitPrices: Prisma.Decimal[],
  floor: Prisma.Decimal | null,
): LandingOffer[] {
  if (!input?.length) return [];
  if (input.length > MAX_OFFERS) {
    throw new OfferError(`A page can carry at most ${MAX_OFFERS} quantity offers.`);
  }
  const unit = unitPrices[0];
  if (!unit || unitPrices.some((p) => !p.equals(unit))) {
    throw new OfferError(
      'Quantity offers need every variety on the page at the same price.',
    );
  }

  const rungs = [...input].sort((a, b) => a.qty - b.qty);
  const seen = new Set<number>();
  let prev = unit; // rung 1
  return rungs.map((r) => {
    if (!Number.isInteger(r.qty) || r.qty < 2 || r.qty > 20) {
      throw new OfferError('An offer quantity has to be between 2 and 20.');
    }
    if (seen.has(r.qty)) {
      throw new OfferError(`There are two offers for ${r.qty} pieces.`);
    }
    seen.add(r.qty);

    let total: Prisma.Decimal;
    try {
      total = new Prisma.Decimal(r.total).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    } catch {
      throw new OfferError('An offer price is not a number.');
    }
    if (!total.isFinite() || total.lessThanOrEqualTo(0)) {
      throw new OfferError('An offer price has to be above zero.');
    }
    if (total.greaterThanOrEqualTo(unit.mul(r.qty))) {
      throw new OfferError(
        `The offer for ${r.qty} has to cost less than ${unit.mul(r.qty).toFixed(2)} — otherwise it is not an offer.`,
      );
    }
    if (total.lessThanOrEqualTo(prev)) {
      throw new OfferError(
        `The offer for ${r.qty} has to cost more than the smaller bundle before it.`,
      );
    }
    if (floor) {
      const min = floor.mul(r.qty).toDecimalPlaces(2, Prisma.Decimal.ROUND_UP);
      if (total.lessThan(min)) {
        throw new OfferError(
          `The offer for ${r.qty} cannot be below ${min.toFixed(2)} (${floor.toFixed(2)} per piece).`,
        );
      }
    }
    prev = total;
    return {
      qty: r.qty,
      total: total.toFixed(2),
      label: r.label?.trim() ? r.label.trim().slice(0, 30) : null,
    };
  });
}

/**
 * What the customer pays for `qty` pieces at `unit` each.
 *
 * An exact rung wins; any other quantity is plain `unit × qty`. Deliberately NOT
 * "the best rung at or below qty plus singles" — the page only ever offers the
 * rungs it shows, and a pricing rule the customer cannot see on the page is a
 * total he will dispute at the door.
 */
export function totalFor(
  unit: Prisma.Decimal,
  qty: number,
  offers: LandingOffer[],
): Prisma.Decimal {
  const rung = offers.find((o) => o.qty === qty);
  return rung
    ? new Prisma.Decimal(rung.total)
    : unit.mul(qty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * WhatsApp number → international digits, or null. '+', spaces, dashes and
 * brackets are what sellers paste; anything else is refused.
 */
export function normaliseWhatsapp(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  if (!/^[+\d\s\-()]+$/.test(s)) {
    throw new OfferError('The WhatsApp number can only contain digits.');
  }
  const digits = s.replace(/\D/g, '').replace(/^00/, '');
  if (digits.length < 8 || digits.length > 15) {
    throw new OfferError(
      'Write the WhatsApp number with its country code, e.g. 966501234567.',
    );
  }
  return digits;
}
