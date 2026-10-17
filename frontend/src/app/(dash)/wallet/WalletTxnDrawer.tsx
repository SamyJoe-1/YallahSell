"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill, TONE_CLASS } from "@/components/table/cells";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { BalanceDetails, PaymentDetails } from "./PaymentDetails";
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
 * it came from, the fee lines, the product cost lines, the `order_ledger` split
 * that produced the amount, and the settlement math echoed line by line.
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
  if (["returned", "cancelled", "canceled", "rejected"].includes(status))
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
  accent?: "success";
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
        <div className="flex w-full items-center justify-between gap-2">
          <Button size="sm" variant="outline" onClick={onClose}>
            Close
          </Button>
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
      }
    >
      {detail && (
        <div className="space-y-2">
          {/* One header strip replaces the two Transaction / Order cards. */}
          <div className="flex flex-wrap items-center gap-1.5">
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
            {isOrder && <Fact label="Epoch" value={detail.row.epoch} />}
            {detail.row.note && !detail.payment && (
              <Fact label="Note" tone="warning" value={detail.row.note} />
            )}
          </div>

          <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
            <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
              Wallet balance
            </h4>
            <BalanceDetails balance={detail.balance} row={detail.row} />
          </section>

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
              <Tbl title={`Primary (${cur})`}>
                <Row
                  label="Primary total"
                  value={formatMoney(b.primaryTotal, cur)}
                />
                <Row
                  label="Primary cost"
                  value={formatMoney(`-${b.primaryCostTotal}`, cur)}
                />
                <Row
                  label="Delivery fee"
                  value={formatMoney(`-${b.deliveryFee}`, cur)}
                />
                {Number(b.rtoFee) > 0 && (
                  <Row
                    label="RTO fee"
                    value={formatMoney(`-${b.rtoFee}`, cur)}
                  />
                )}
                <Row
                  strong
                  label="= Primary net"
                  value={formatMoney(b.primaryNet, cur)}
                />
              </Tbl>

              <Tbl title={`Lift (${cur})`}>
                <Row label="Lift total" value={formatMoney(b.liftTotal, cur)} />
                <Row
                  label="Lift cost"
                  value={formatMoney(`-${b.liftCostTotal}`, cur)}
                />
                <Row
                  label="Lift profit"
                  value={formatMoney(b.liftProfit, cur)}
                />
                {Number(b.freeGiftCost) > 0 && (
                  <Row
                    label="Free-gift cost"
                    value={formatMoney(`-${b.freeGiftCost}`, cur)}
                  />
                )}
                <Row
                  strong
                  label="= Merchant lift net"
                  value={formatMoney(b.marketerLiftNet, cur)}
                />
              </Tbl>

              <Tbl title="Result" className="md:col-span-2">
                {Number(b.feesTotal) > 0 && (
                  <Row
                    label="Fees charged"
                    value={formatMoney(`-${b.feesTotal}`, cur)}
                  />
                )}
                <Row
                  strong
                  accent="success"
                  label="Payout"
                  value={formatMoney(b.payout, cur)}
                />
                <Row label="FX rate (local per USD)" value={b.exchangeRate} />
              </Tbl>
            </div>
          )}

          {(detail.fees.length > 0 || detail.costLines.length > 0) && (
            <div className="grid gap-2 md:grid-cols-2">
              {detail.fees.length > 0 && (
                <Tbl title="Fee lines">
                  {detail.fees.map((f) => (
                    <Row
                      key={f.feeKey}
                      label={f.label}
                      value={formatMoney(f.amount, cur)}
                    />
                  ))}
                </Tbl>
              )}
              {detail.costLines.length > 0 && (
                <Tbl title="Product cost">
                  {detail.costLines.map((l, i) => (
                    <Row
                      key={i}
                      label={`#${l.productId} · ${l.kind} × ${l.qty}`}
                      value={formatMoney(l.lineCost, cur)}
                    />
                  ))}
                </Tbl>
              )}
            </div>
          )}

          {detail.ledger.length > 0 && (
            <Tbl title="Ledger split">
              {detail.ledger.map((l, i) => (
                <Row
                  key={i}
                  label={`${l.account} (${l.reason})`}
                  value={
                    <span>
                      {formatMoney(l.amount, cur)}{" "}
                      <span className="text-[var(--text-faint)]">
                        · {formatUsd(l.baseAmount)}
                      </span>
                    </span>
                  }
                />
              ))}
            </Tbl>
          )}
        </div>
      )}
    </Modal>
  );
}
