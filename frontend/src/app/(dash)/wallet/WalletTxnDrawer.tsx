"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill, TONE_CLASS } from "@/components/table/cells";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { BalanceDetails, ManualDetails, PaymentDetails } from "./PaymentDetails";
import { feeDetailLines } from "@/lib/wallet-fee-details";
import { useCorrectionEditor } from "./WalletTxnCorrection";
import { usePaymentEditor } from "./WalletPaymentEdit";
import {
  fetchWalletTransaction,
  formatMoney,
  formatUsd,
  setWalletTxnStatus,
  WALLET_STATUS_TONE,
  type WalletTxnDetail,
  type WalletTxnRow,
  type WalletTxnStatus,
} from "@/lib/api/wallet";

/**
 * One wallet transaction, expanded — opened by the grid's "Details" action.
 *
 * For a kind-'order' row it shows exactly what the owner asked for: the order
 * it came from, the product cost lines, the Fees Details (operation legs, profile fees,
 * per-item up/cross-sell fees) and the settlement math echoed line by line.
 *
 * If the caller holds `wallet.review`, the footer carries the three accountant
 * actions. Approving / holding / rejecting moves the wallet cards; it never
 * touches the ledger.
 *
 * Layout: dense on purpose — one header strip of facts, then small two-column
 * tables side by side, so the whole thing fits one screen without scrolling.
 */
interface Props {
  open: boolean;
  txn: WalletTxnRow | null;
  canReview: boolean;
  onClose: () => void;
  onChanged: () => void;
}

type FactTone = keyof typeof TONE_CLASS;

/** Header pill: tiny label + value on a tinted capsule. */
function Fact({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: React.ReactNode;
  tone?: FactTone;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1",
        TONE_CLASS[tone],
      )}
    >
      <span className="text-[9px] font-bold uppercase tracking-wider opacity-70">
        {label}
      </span>
      <span className="text-[12px] font-semibold tabular-nums">{value}</span>
    </span>
  );
}

/** Order status → pill tone: delivered is good, dead ends are bad, rest in flight. */
function orderTone(status: string): FactTone {
  if (status === "delivered") return "success";
  if (["returned", "refunded", "cancelled", "canceled", "rejected"].includes(status))
    return "danger";
  return "warning";
}

/** A titled, dense two-column table (label left, value right). */
function Tbl({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]",
        className,
      )}
    >
      <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        {title}
      </h4>
      <table className="w-full text-[12px] tabular-nums">
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

function Row({
  label,
  value,
  strong,
  accent,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** A running-total line — bold with a faint tint. */
  strong?: boolean;
  accent?: "success" | "danger";
}) {
  return (
    <tr
      className={cn(
        "border-b border-[var(--border-subtle)] last:border-0",
        strong && "bg-[var(--surface-muted)] font-semibold",
      )}
    >
      <td className="px-2.5 py-[3px] text-[var(--text-muted)]">{label}</td>
      <td
        className={cn(
          "px-2.5 py-[3px] text-end",
          accent === "success" && "font-semibold text-[var(--color-success)]",
          accent === "danger" && "font-semibold text-[var(--color-danger)]",
        )}
      >
        {value}
      </td>
    </tr>
  );
}

export function WalletTxnDrawer({
  open,
  txn,
  canReview,
  onClose,
  onChanged,
}: Props) {
  const router = useAppRouter();
  // The parent keys this component by the transaction id, so every open is a
  // fresh mount — `null` / `true` below ARE the reset state and the effect only
  // fetches (setState lives in the async callbacks, never the effect body).
  const [detail, setDetail] = React.useState<WalletTxnDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open || !txn) return;
    let cancelled = false;
    fetchWalletTransaction(txn.id)
      .then((d) => !cancelled && setDetail(d))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, txn]);

  // Admin "Edit" - a wallet-only correction (see WalletTxnCorrection.tsx).
  const ed = useCorrectionEditor({
    detail,
    onDone: () => {
      onChanged();
      onClose();
    },
  });

  // Admin "Edit" on a withdrawal / invoice payment (clone + replace, <= 7 days).
  const pe = usePaymentEditor({
    detail,
    onDone: () => {
      onChanged();
      onClose();
    },
  });
  const editing = ed.editing || pe.editing;

  const act = async (status: WalletTxnStatus): Promise<void> => {
    if (!txn) return;
    setBusy(true);
    try {
      await setWalletTxnStatus(txn.id, status);
      notify.success(`Transaction ${status}.`);
      onChanged();
      onClose();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cur = detail?.row.currencyCode ?? txn?.currencyCode ?? "";
  const b = detail?.breakdown;
  const isOrder = (detail?.row.kind ?? txn?.kind) === "order";
  // Total pieces on the order (every line kind) — clearer than the internal epoch.
  const pcs = (detail?.costLines ?? []).reduce((s, l) => s + l.qty, 0);
  const status = detail?.row.status ?? txn?.status;

  return (
    <Modal
      open={open}
      onClose={onClose}
      loading={loading}
      size="lg"
      title={
        <span className="flex items-center gap-2">
          {detail?.payment ? detail.row.label : "Transaction"}
          {txn?.orderId && (
            <span className="font-mono text-[13px] text-[var(--text-faint)]">
              #{txn.orderId}
            </span>
          )}
          {status && (
            <Pill tone={WALLET_STATUS_TONE[status]}>{status}</Pill>
          )}
        </span>
      }
      footer={
        editing ? (
          pe.editing ? pe.footer : ed.footer
        ) : (
        <div className="flex w-full items-center justify-between gap-2">
          <span className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onClose}>
              Close
            </Button>
            {canReview && detail?.correctionDraft && (
              <Button size="sm" variant="outline" onClick={ed.start}>
                Edit
              </Button>
            )}
            {detail?.payment?.canEdit && (
              <Button size="sm" variant="outline" onClick={pe.start}>
                Edit
              </Button>
            )}
            {txn && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  window.open(`/print/wallet-txn/${txn.id}`, "_blank", "noopener")
                }
              >
                Print
              </Button>
            )}
          </span>
          {canReview && isOrder && (
            <span className="flex gap-2">
              {status !== "pending" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => act("pending")}
                >
                  Hold
                </Button>
              )}
              {status !== "rejected" && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => act("rejected")}
                >
                  Reject
                </Button>
              )}
              {status !== "approved" && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => act("approved")}
                >
                  Approve
                </Button>
              )}
            </span>
          )}
        </div>
        )
      }
    >
      {detail && pe.editing && pe.body}
      {detail && ed.editing && ed.body}
      {detail && !editing && (
        <div className="space-y-2">
          {/* One header strip replaces the two Transaction / Order cards. */}
          {/* Phone: only what matters as pills (order, status, note); the rest is
              one quiet line. The amounts are already in the balance block. */}
          <div className="space-y-1 sm:hidden">
            <div className="flex flex-wrap items-center gap-1.5">
              {isOrder && detail.row.orderId && (
                <Fact
                  label="Order"
                  tone="info"
                  value={
                    <button
                      type="button"
                      className="font-mono hover:underline"
                      onClick={() => {
                        onClose();
                        router.push(`/orders/${detail.row.orderId}`);
                      }}
                    >
                      #{detail.row.orderId}
                    </button>
                  }
                />
              )}
              {isOrder && detail.orderStatus && (
                <Fact label="Status" tone={orderTone(detail.orderStatus)} value={detail.orderStatus} />
              )}
              {!isOrder && <Fact label="Kind" tone="info" value={detail.row.kind} />}
              {detail.row.note && !detail.payment && (
                <Fact label="Note" tone="warning" value={detail.row.note} />
              )}
            </div>
            <p className="text-[11px] text-[var(--text-faint)]">
              {[
                isOrder ? detail.orderType : null,
                isOrder && pcs > 0 ? `${pcs} pcs` : null,
                new Date(detail.row.createdAt).toLocaleString(),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>

          <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
            <Fact
              label="USD"
              tone={detail.row.grossBase.trimStart().startsWith("-") ? "danger" : "success"}
              value={formatUsd(detail.row.grossBase)}
            />
            {detail.row.grossSrc && (
              <Fact
                label={cur || "Local"}
                tone={detail.row.grossSrc.trimStart().startsWith("-") ? "danger" : "success"}
                value={formatMoney(detail.row.grossSrc, cur)}
              />
            )}
            <Fact label="Kind" tone="info" value={detail.row.kind} />
            <Fact
              label="Created"
              value={new Date(detail.row.createdAt).toLocaleString()}
            />
            {isOrder && detail.row.orderId && (
              <Fact
                label="Order"
                tone="info"
                value={
                  <button
                    type="button"
                    className="font-mono hover:underline"
                    onClick={() => {
                      onClose();
                      router.push(`/orders/${detail.row.orderId}`);
                    }}
                  >
                    #{detail.row.orderId}
                  </button>
                }
              />
            )}
            {isOrder && detail.orderType && (
              <Fact label="Type" value={detail.orderType} />
            )}
            {isOrder && detail.orderStatus && (
              <Fact label="Status" tone={orderTone(detail.orderStatus)} value={detail.orderStatus} />
            )}
            {isOrder && pcs > 0 && <Fact label="Items" value={`${pcs} pcs`} />}
            {detail.row.note && !detail.payment && (
              <Fact label="Note" tone="warning" value={detail.row.note} />
            )}
            {detail.replacesTxnId && (
              <Fact label="Corrects" tone="info" value={`#${detail.replacesTxnId}`} />
            )}
            {detail.replacedByTxnId && (
              <Fact label="Replaced by" tone="info" value={`#${detail.replacedByTxnId}`} />
            )}
          </div>

          <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
            <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
              Wallet balance
            </h4>
            <BalanceDetails balance={detail.balance} row={detail.row} />
          </section>

          <ManualDetails row={detail.row} />

          {detail.payment && (
            <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
                {detail.payment.direction === "withdrawal"
                  ? "Withdrawal details"
                  : "Invoice payment details"}
              </h4>
              <PaymentDetails payment={detail.payment} />
            </section>
          )}

          {b && (
            <div className="grid gap-2 md:grid-cols-2">
              <Tbl title={`Primary Profit (${cur})`}>
                <Row label="Primary total" value={formatMoney(b.primaryTotal, cur)} />
                <Row label="Primary cost" value={formatMoney(`-${b.primaryCostTotal}`, cur)} />
                <Row
                  label={Number(b.callcenterFee) > 0 ? "Operation fees" : "Delivery fee"}
                  value={formatMoney(`-${b.deliveryFee}`, cur)}
                />
                {Number(b.rtoFee) > 0 && (
                  <Row label="RTO fee" value={formatMoney(`-${b.rtoFee}`, cur)} />
                )}
                <Row strong label="= Primary net" value={formatMoney(b.primaryNet, cur)} />
              </Tbl>

              <Tbl title={`Profit Lift (${cur})`}>
                <Row label="Lift total" value={formatMoney(b.liftTotal, cur)} />
                <Row label="Lift cost" value={formatMoney(`-${b.liftCostTotal}`, cur)} />
                {Number(b.liftFeesTotal) > 0 && (
                  <Row label="Up/cross-sell fees" value={formatMoney(`-${b.liftFeesTotal}`, cur)} />
                )}
                {Number(b.freeGiftCost) > 0 && (
                  <Row label="Free-gift cost" value={formatMoney(`-${b.freeGiftCost}`, cur)} />
                )}
                <Row strong label="= Merchant lift net" value={formatMoney(b.liftNetAfterFees, cur)} />
              </Tbl>

              <Tbl title="Result">
                <Row label="Primary profit" value={formatMoney(b.primaryNet, cur)} />
                <Row label="Lift profit" value={formatMoney(b.liftNetAfterFees, cur)} />
                {Number(b.feesTotal) - Number(b.liftFeesTotal) > 0 && (
                  <Row
                    label="Other fees charged"
                    value={formatMoney(
                      `-${(Number(b.feesTotal) - Number(b.liftFeesTotal)).toFixed(2)}`,
                      cur,
                    )}
                  />
                )}
                <Row
                  strong
                  accent={
                    Number(b.payout) < 0 || detail.orderStatus === "returned"
                      ? "danger"
                      : "success"
                  }
                  label="Payout"
                  value={
                    <span>
                      {formatMoney(b.payout, cur)}{" "}
                      <span className="font-normal text-[var(--text-faint)]">
                        ({formatUsd(detail.row.grossBase)})
                      </span>
                    </span>
                  }
                />
                <Row label="FX rate (local per USD)" value={b.exchangeRate} />
              </Tbl>

              {detail.costLines.length > 0 ? (
                <Tbl title="Product cost">
                  {detail.costLines.map((l, i) => (
                    <Row
                      key={i}
                      label={`#${l.productId} · ${l.kind} × ${l.qty}`}
                      value={formatMoney(l.lineCost, cur)}
                    />
                  ))}
                </Tbl>
              ) : (
                <div />
              )}
            </div>
          )}

          {b && (
            <Tbl title="Fees Details">
              {feeDetailLines(detail).length === 0 ? (
                <Row label="No fees on this order" value="—" />
              ) : (
                feeDetailLines(detail).map((f, i) => (
                  <Row key={i} label={f.label} value={formatMoney(`-${f.amount}`, cur)} />
                ))
              )}
            </Tbl>
          )}
        </div>
      )}
    </Modal>
  );
}
