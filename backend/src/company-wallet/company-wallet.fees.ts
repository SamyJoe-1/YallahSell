import { Prisma } from '../prisma/catalog/generated';
import { FEE_OPTIONS } from '../finance/fee-options';
import { POS_FEE_KEY, POS_FEE_LABEL } from '../orders/pos-fee';

/**
 * What makes up "Fees" on one order, as SQL. PURE: no Prisma client, no I/O.
 *
 * The figure is the merchant wallet's own (see `costOf` / `orderMoneyFor` in
 * wallet.service.ts), split into parts so the Fees filter can add up only the
 * picked ones. Every part is an option of the filter, so picking all of them
 * equals picking none.
 *
 * `o` is the `orders` row. An order that is not settled (open, or Reset) owes
 * nothing yet: its `order_fees` rows exist but are not money.
 */
const sql = Prisma.sql;

/** Drop-shipping legs: snapshot columns on the order, not `order_fees` rows. */
const LEGS: Readonly<Record<string, Prisma.Sql>> = {
  'leg.delivery': sql`o.delivery_fee`,
  'leg.callcenter': sql`o.callcenter_fee`,
  'leg.rto': sql`o.rto_fee`,
};
export const PRODUCT_COST_KEY = 'product.cost';
export const STORE_FEE_KEY = 'store.fee';

export interface CompanyFeeOption {
  key: string;
  label: string;
  /** i18n key, for the fees that come from the fee profile. */
  labelKey: string | null;
}

export const COMPANY_FEE_OPTIONS: readonly CompanyFeeOption[] = [
  ...FEE_OPTIONS.map((f) => ({
    key: f.key,
    label: f.label,
    labelKey: f.labelKey,
  })),
  { key: 'leg.delivery', label: 'Delivery', labelKey: null },
  { key: 'leg.callcenter', label: 'Call center', labelKey: null },
  { key: 'leg.rto', label: 'RTO', labelKey: null },
  { key: POS_FEE_KEY, label: POS_FEE_LABEL, labelKey: null },
  { key: STORE_FEE_KEY, label: 'Store fee', labelKey: null },
  { key: PRODUCT_COST_KEY, label: 'Product Cost', labelKey: null },
];

/** `null` = no Fees filter. Keys are sorted so the same pick is one cache key. */
export type FeeSelection = readonly string[] | null;

const accrued = (keys: readonly string[]): Prisma.Sql =>
  keys.length === 0
    ? sql`0`
    : sql`(SELECT COALESCE(SUM(f.amount), 0) FROM order_fees f
            WHERE f.order_id = o.id AND f.epoch = o.epoch AND f.fee_key IN (${Prisma.join([...keys])}))`;

const PRODUCT_COST = sql`IF(o.status = 'delivered' AND (o.type = 'drop_shipping' OR o.finance_managed = 1),
  o.primary_cost_total + o.lift_cost_total + o.free_gift_cost + COALESCE(o.company_lift_net, 0), 0)`;

/** Everything except the product cost and POS Fees: what an agency pays when it is billed. */
function workFees(sel: FeeSelection): Prisma.Sql {
  if (sel === null) {
    return sql`(COALESCE(o.fees_total, 0) - ${accrued([POS_FEE_KEY])} + o.delivery_fee + o.callcenter_fee + o.rto_fee)`;
  }
  const profile = sel.filter((k) => FEE_OPTIONS.some((f) => f.key === k));
  const legs = sel.filter((k) => k in LEGS).map((k) => LEGS[k]);
  return sql`(${accrued(profile)}${legs.length ? sql` + ${Prisma.join(legs, ' + ')}` : Prisma.empty})`;
}

/**
 * The fees on the MERCHANT's own row. When an agency is billed for the order
 * (130) only the product cost and POS Fees stay here; the rest is on the
 * agency's row, so an order is never counted twice.
 */
export function merchantFees(sel: FeeSelection): Prisma.Sql {
  const pos =
    sel === null || sel.includes(POS_FEE_KEY) ? accrued([POS_FEE_KEY]) : sql`0`;
  const cost =
    sel === null || sel.includes(PRODUCT_COST_KEY) ? PRODUCT_COST : sql`0`;
  return sql`IF(o.finance_settled_at IS NULL, 0,
    IF(o.fee_payer_id IS NULL, ${workFees(sel)}, 0) + ${pos} + ${cost})`;
}

/** The fees on the AGENCY's row of an order it is billed for. */
export function payerFees(sel: FeeSelection): Prisma.Sql {
  return sql`IF(o.finance_settled_at IS NULL OR o.fee_payer_id IS NULL, 0, ${workFees(sel)})`;
}

/** The COD is money we collected: the Total Orders card's own definition. */
export const COD_COUNTS = sql`(o.deleted_at IS NULL AND o.status = 'delivered' AND o.finance_managed = 1 AND o.payment = 'paid')`;

/**
 * Whether the COD printed on THIS row is in Total Orders. An agency's row prints
 * the same COD as the merchant's, which carries it unless the Fees filter hid it.
 */
export function rowCodCounts(sel: FeeSelection): Prisma.Sql {
  const agency =
    sel === null ? sql`FALSE` : sql`${COD_COUNTS} AND ${merchantFees(sel)} = 0`;
  return sql`IF(t.kind = 'agency_fee', ${agency}, ${COD_COUNTS})`;
}

/** Fees of one transaction row. NULL = this kind of row carries none (a dash). */
export function rowFees(sel: FeeSelection): Prisma.Sql {
  const store =
    sel === null || sel.includes(STORE_FEE_KEY) ? sql`-t.gross_base` : sql`0`;
  return sql`CASE t.kind
    WHEN 'order' THEN ${merchantFees(sel)}
    WHEN 'refund' THEN ${merchantFees(sel)}
    WHEN 'agency_fee' THEN ${payerFees(sel)}
    WHEN 'store_fee' THEN ${store}
    ELSE NULL END`;
}
