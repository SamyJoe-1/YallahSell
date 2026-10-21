import type { WalletTxnDetail } from "@/lib/api/wallet";

export interface FeeDetailLine {
  label: string;
  /** Positive magnitude; the UI prints it as a deduction. */
  amount: string;
}

const LIFT_KEYS = new Set(["order.upsell", "order.crosssell"]);

/**
 * The "Fees Details" lines of one order transaction, straight from the backend:
 *   - the drop-shipping operation legs (delivery / call centre / RTO) from the
 *     order's snapshotted rates,
 *   - every other fee-profile line exactly as accrued,
 *   - up-sell / cross-sell fees on their own lines with the per-item rate,
 *     which comes from the fee profile's accrued rows — never computed here.
 */
export function feeDetailLines(detail: WalletTxnDetail): FeeDetailLine[] {
  const b = detail.breakdown;
  if (!b) return [];
  const out: FeeDetailLine[] = [];
  const pos = (v: string): boolean => Number(v) > 0;

  if (pos(b.deliveryLegFee)) out.push({ label: "Delivery fees", amount: b.deliveryLegFee });
  if (pos(b.callcenterFee)) out.push({ label: "Call center fees", amount: b.callcenterFee });
  if (pos(b.rtoFee)) out.push({ label: "RTO fees", amount: b.rtoFee });

  for (const f of detail.fees) {
    if (!LIFT_KEYS.has(f.feeKey)) out.push({ label: f.label, amount: f.amount });
  }

  const qtyOf = (kind: string): number =>
    detail.costLines.filter((l) => l.kind === kind).reduce((s, l) => s + l.qty, 0);
  for (const [key, kind, name] of [
    ["order.upsell", "up_sell", "Up-sell"],
    ["order.crosssell", "cross_sell", "Cross-sell"],
  ] as const) {
    const f = detail.fees.find((x) => x.feeKey === key);
    if (!f) continue;
    const qty = qtyOf(kind);
    out.push({
      label:
        qty > 0
          ? `${name} (${(Number(f.amount) / qty).toFixed(2)} × ${qty} pcs)`
          : name,
      amount: f.amount,
    });
  }
  return out;
}
