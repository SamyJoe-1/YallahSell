/**
 * THE PRIMARY (drop-shipping) LINE'S SELLING-PRICE POLICY (043).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT THIS IS
 * ═════════════════════════════════════════════════════════════════════════════
 * A per-country JSON policy stored on `margin_profiles.primary_margin`, applied
 * to `base = trader_price + operation`, where
 *
 *   operation = country_fees.delivery_fee + country_fees.callcenter_fee
 *
 * It answers ONE question: what does a primary line's selling price AUTO-FILL at
 * before an operator edits it. It never settles money — `orders.primaryTotal`
 * (the marketer's declared COD) is unaffected by anything in this file.
 *
 *   flat    {"mode":"percent","value":"20.00"}   → base × (1 + 20/100)
 *           {"mode":"fixed","value":"5.00"}      → base + 5
 *   banded  {"bands":[{min,max,mode,value}, ...]}
 *           → the band is CHOSEN by where the PRODUCT PRICE (`trader_price`,
 *             NOT `base`) falls in [min,max]; the chosen margin is then applied
 *             to `base` exactly like the flat case. First match wins; no band
 *             matches → `base`.
 *   null    → base
 *
 * ▲ THE TWO NUMBERS ARE DIFFERENT ON PURPOSE. The range is a property of the
 *   goods ("items that cost 1–25"), so it keys off the product price. What the
 *   band then charges still has to cover the operation, so the % or the fixed
 *   amount lands on `product price + operation`.
 *
 * The Margin Profiles form REFUSES to save overlapping bands (`validate`), so
 * "first match" is only ever reached with a single candidate — it is the
 * runtime safety net, not the design.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * TWO RULES THAT ARE NOT NEGOTIABLE
 * ═════════════════════════════════════════════════════════════════════════════
 * • ROUND TO ONE DECIMAL (owner's call: 20.6212 → 20.6), half-up.
 * • NEVER BELOW `base`. A policy that rounds under cost is clamped back up to
 *   `base` — the floor a primary selling price may not cross is `cost +
 *   operation`, and the auto-fill must not itself violate it.
 *
 * AMOUNTS ARE STRINGS in and out. A JSON number is an IEEE-754 double and 12.10
 * comes back from `JSON.parse` as 12.099999999999999; these get multiplied by
 * order volume. Same rule `profile_fees.details` (013) already follows.
 *
 * ▲ NOT read by up-sell / cross-sell. That path is `SellRulesService.derive`
 *   over `merchant_profit` / `system_fee` / `auto_uplift`, and 043 does not
 *   touch it.
 */

import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';

const D = (v: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(v);
const round1 = (d: Prisma.Decimal): Prisma.Decimal =>
  d.toDecimalPlaces(1, Prisma.Decimal.ROUND_HALF_UP);
const money2 = (d: Prisma.Decimal): Prisma.Decimal =>
  d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export type PrimaryMarginMode = 'percent' | 'fixed';

export interface PrimaryMarginBand {
  /** Inclusive lower bound, on `base` (cost + operation), as a decimal string. */
  min: string;
  /** Inclusive upper bound. */
  max: string;
  mode: PrimaryMarginMode;
  /** `percent`: 20 = +20%. `fixed`: a currency amount added to `base`. */
  value: string;
}

export type PrimaryMarginRule =
  | { kind: 'flat'; mode: PrimaryMarginMode; value: string }
  | { kind: 'bands'; bands: PrimaryMarginBand[] };

/** Hard cap on band count — a per-country price list, not a lookup table. */
const MAX_BANDS = 24;

// ─────────────────────────────────────────────────────────────────────────────
// READ — lenient. A malformed blob degrades to `null` (price = base), the same
// way every other reader of these JSON columns behaves. Never throws.
// ─────────────────────────────────────────────────────────────────────────────

export function readPrimaryMargin(raw: unknown): PrimaryMarginRule | null {
  const o = asObject(raw);
  if (!o) return null;

  if (Array.isArray(o.bands)) {
    const bands: PrimaryMarginBand[] = [];
    for (const entry of o.bands) {
      const b = asObject(entry);
      if (!b) continue;
      const min = decStr(b.min);
      const max = decStr(b.max);
      const value = decStr(b.value);
      const mode = b.mode === 'percent' || b.mode === 'fixed' ? b.mode : null;
      if (min === null || max === null || value === null || mode === null) continue;
      bands.push({ min, max, mode, value });
    }
    return bands.length ? { kind: 'bands', bands } : null;
  }

  if (o.mode === 'percent' || o.mode === 'fixed') {
    const value = decStr(o.value);
    return value === null ? null : { kind: 'flat', mode: o.mode, value };
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// APPLY
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `base` → the auto-fill selling price. `rule` null ⇒ `base` (rounded 1dp).
 *
 * `bandKey` is the value the BANDS are matched against — the PRODUCT PRICE
 * (`trader_price`), NOT `base`. It is ignored for a flat rule. Passing `base`
 * here would be the bug this parameter exists to prevent: it would make the
 * band a function of the operation fee, which is not what a "1–25 riyal" band
 * means.
 */
export function applyPrimaryMargin(
  base: Prisma.Decimal,
  rule: PrimaryMarginRule | null,
  bandKey: Prisma.Decimal,
): Prisma.Decimal {
  const applied = applyMargin(base, rule, bandKey);
  // NO policy, or no band matched the product price ⇒ the price is `base`
  // EXACTLY ("product cost + operation directly", owner's words) — not put
  // through the 1dp rounding, which could nudge a clean 326.25 to 326.30.
  if (applied === null) return money2(base);
  const out = round1(applied);
  // The floor is `base`; a policy (or a round-down) that lands under it is
  // clamped. Money precision so callers can `.toFixed(2)` cleanly.
  return out.lessThan(base) ? money2(base) : money2(out);
}

/** The margin result, or `null` when nothing applies (no rule / no band hit). */
function applyMargin(
  base: Prisma.Decimal,
  rule: PrimaryMarginRule | null,
  bandKey: Prisma.Decimal,
): Prisma.Decimal | null {
  if (!rule) return null;
  if (rule.kind === 'flat') return applyOne(base, rule.mode, rule.value);
  for (const b of rule.bands) {
    // Band chosen by the PRODUCT PRICE; margin applied to `base`.
    if (bandKey.gte(D(b.min)) && bandKey.lte(D(b.max))) {
      return applyOne(base, b.mode, b.value);
    }
  }
  return null;
}

function applyOne(
  base: Prisma.Decimal,
  mode: PrimaryMarginMode,
  value: string,
): Prisma.Decimal {
  return mode === 'percent'
    ? base.plus(base.mul(D(value)).div(100))
    : base.plus(D(value));
}

// ─────────────────────────────────────────────────────────────────────────────
// VALIDATE — strict. The write path (MarginProfileService.save) calls this on
// the parsed form input. Throws AppException.validation with a sentence a human
// can act on. Returns the NORMALISED storage object, or null to clear.
// ─────────────────────────────────────────────────────────────────────────────

export interface PrimaryMarginBandInputShape {
  min?: string | null;
  max?: string | null;
  mode?: string | null;
  value?: string | null;
}

export interface PrimaryMarginInputShape {
  /** 'flat' | 'bands'. null / undefined / 'none' ⇒ clear the policy. */
  kind?: string | null;
  mode?: string | null;
  value?: string | null;
  bands?: PrimaryMarginBandInputShape[] | null;
}

/** `null` clears; anything else is a validated `{mode,value}` or `{bands}`. */
export function validatePrimaryMargin(
  input: PrimaryMarginInputShape | null | undefined,
): Prisma.InputJsonValue | null {
  if (!input || input.kind == null || input.kind === 'none' || input.kind === '') {
    return null;
  }

  if (input.kind === 'flat') {
    const mode = mustMode(input.mode);
    const value = mustAmount(input.value, 'The margin value');
    if (mode === 'percent') mustPercent(value);
    return { mode, value };
  }

  if (input.kind === 'bands') {
    const rows = input.bands ?? [];
    if (rows.length === 0) {
      throw AppException.validation('Add at least one band, or set the policy to a flat margin.');
    }
    if (rows.length > MAX_BANDS) {
      throw AppException.validation(`Too many bands (max ${MAX_BANDS}).`);
    }

    const bands = rows.map((r, i) => {
      const label = `Band ${i + 1}`;
      const min = mustAmount(r.min, `${label} minimum`);
      const max = mustAmount(r.max, `${label} maximum`);
      if (D(max).lessThan(D(min))) {
        throw AppException.validation(`${label}: the maximum (${max}) is below the minimum (${min}).`);
      }
      const mode = mustMode(r.mode, label);
      const value = mustAmount(r.value, `${label} value`);
      if (mode === 'percent') mustPercent(value, label);
      return { min, max, mode, value };
    });

    // ── OVERLAP CHECK ──────────────────────────────────────────────────────
    // Sorted by `min`, any pair overlaps iff the next band starts on or before
    // the current one ends (bounds are inclusive both sides). This is what
    // makes "first match wins" at read time a safety net rather than a coin
    // flip — after this passes there is exactly one match for any `base`.
    const sorted = [...bands].sort((a, b) => (D(a.min).lessThan(D(b.min)) ? -1 : 1));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      if (D(cur.min).lte(D(prev.max))) {
        throw AppException.validation(
          `Bands ${prev.min}–${prev.max} and ${cur.min}–${cur.max} overlap. ` +
            'Every band must cover a distinct range.',
        );
      }
    }

    return { bands };
  }

  throw AppException.validation(`Unknown primary margin type "${input.kind}".`);
}

// ─────────────────────────────────────────────────────────────────────────────
// helpers
// ─────────────────────────────────────────────────────────────────────────────

function asObject(raw: unknown): Record<string, unknown> | null {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

/** A finite, non-negative decimal with ≤ 2 places, as a trimmed string, or null. */
function decStr(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return s;
}

function mustAmount(v: unknown, label: string): string {
  const s = decStr(v);
  if (s === null) {
    throw AppException.validation(`${label} must be a number with at most 2 decimals.`);
  }
  return s;
}

function mustMode(v: unknown, label = 'The margin'): PrimaryMarginMode {
  if (v === 'percent' || v === 'fixed') return v;
  throw AppException.validation(`${label} must be a percentage or a fixed amount.`);
}

function mustPercent(value: string, label = 'The margin'): void {
  // A sanity ceiling, not a business rule: a 4-digit percentage is a typo.
  if (D(value).greaterThan(D('1000'))) {
    throw AppException.validation(`${label} percentage (${value}%) looks wrong.`);
  }
}
