"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/table/cells";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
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
 */
interface Props {
  open: boolean;
  txn: WalletTxnRow | null;
  canReview: boolean;
  onClose: () => void;
  onChanged: () => void;
}

/**
 * One label/value pair, stacked. These live inside a `Section` grid, so several
 * sit side by side on a row instead of each eating a full line — the panel that
 * used to scroll now fits.
 *
 * `span` promotes a cell to the full grid width (running-total lines, dividers);
 * `accent` tints the value.
 */
function Cell({
  label,
  value,
  span,
  accent,
}: {
  label: string;
  value: React.ReactNode;
  span?: boolean;
  accent?: "success";
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5 py-1", span && "col-span-full")}>
      <span className="text-[11px] uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </span>
      <span
        className={cn(
          "truncate text-[13px] tabular-nums",
          accent === "success" && "font-semibold text-[var(--color-success)]",
        )}
      >
        {value}
      </span>
    </div>
  );
}

/** Full-width rule between running-total blocks inside a `Section`. */
function Divider() {
  return <div className="col-span-full my-1 border-t border-[var(--border-subtle)]" />;
}

function Section({
  title,
  children,
  cols = 3,
}: {
  title: string;
  children: React.ReactNode;
  /** Max columns at the widest breakpoint. */
  cols?: 2 | 3;
}) {
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3">
      <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        {title}
      </h4>
      <div
        className={cn(
          "grid gap-x-6 gap-y-1",
          cols === 2
            ? "sm:grid-cols-2"
            : "sm:grid-cols-2 md:grid-cols-3",
        )}
      >
        {children}
      </div>
    </section>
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
      size="xl"
      title={
        <span className="flex items-center gap-2">
          Transaction
          {txn?.orderReference && (
            <span className="font-mono text-[13px] text-[var(--text-faint)]">
              {txn.orderReference}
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
        <div className="space-y-3">
          <div
            className={cn(
              "grid gap-3",
              isOrder && detail.row.orderId && "md:grid-cols-2",
            )}
          >
            <Section title="Transaction">
              <Cell
                label="Amount (USD)"
                accent="success"
                value={formatUsd(detail.row.grossBase)}
              />
              {detail.row.grossSrc && (
                <Cell
                  label="Amount (order currency)"
                  value={formatMoney(detail.row.grossSrc, cur)}
                />
              )}
              <Cell label="Kind" value={detail.row.kind} />
              <Cell
                label="Created"
                value={new Date(detail.row.createdAt).toLocaleString()}
              />
              {detail.row.note && (
                <Cell label="Note" span value={detail.row.note} />
              )}
            </Section>

            {isOrder && detail.row.orderId && (
              <Section title="Order">
                <Cell
                  label="Reference"
                  value={
                    <button
                      type="button"
                      className="font-mono text-[var(--color-primary)] hover:underline"
                      onClick={() => {
                        onClose();
                        router.push(`/orders/${detail.row.orderId}`);
                      }}
                    >
                      {detail.row.orderReference}
                    </button>
                  }
                />
                {detail.orderType && (
                  <Cell label="Type" value={detail.orderType} />
                )}
                {detail.orderStatus && (
                  <Cell label="Status" value={detail.orderStatus} />
                )}
                <Cell label="Epoch" value={detail.row.epoch} />
              </Section>
            )}
          </div>

          {b && (
            <Section title={`Settlement (${cur})`}>
              <Cell label="Primary total" value={formatMoney(b.primaryTotal, cur)} />
              <Cell
                label="Primary cost"
                value={formatMoney(`-${b.primaryCostTotal}`, cur)}
              />
              <Cell
                label="Delivery fee"
                value={formatMoney(`-${b.deliveryFee}`, cur)}
              />
              {Number(b.rtoFee) > 0 && (
                <Cell label="RTO fee" value={formatMoney(`-${b.rtoFee}`, cur)} />
              )}
              <Cell
                label="= Primary net"
                span
                value={<strong>{formatMoney(b.primaryNet, cur)}</strong>}
              />
              <Divider />
              <Cell label="Lift total" value={formatMoney(b.liftTotal, cur)} />
              <Cell
                label="Lift cost"
                value={formatMoney(`-${b.liftCostTotal}`, cur)}
              />
              <Cell label="Lift profit" value={formatMoney(b.liftProfit, cur)} />
              {Number(b.freeGiftCost) > 0 && (
                <Cell
                  label="Free-gift cost"
                  value={formatMoney(`-${b.freeGiftCost}`, cur)}
                />
              )}
              <Cell
                label="= Marketer lift net"
                span
                value={<strong>{formatMoney(b.marketerLiftNet, cur)}</strong>}
              />
              <Divider />
              {Number(b.feesTotal) > 0 && (
                <Cell
                  label="Fees charged"
                  value={formatMoney(`-${b.feesTotal}`, cur)}
                />
              )}
              <Cell
                label="Payout"
                accent="success"
                value={<strong>{formatMoney(b.payout, cur)}</strong>}
              />
              <Cell label="FX rate (local per USD)" value={b.exchangeRate} />
            </Section>
          )}

          {detail.fees.length > 0 && (
            <Section title="Fee lines">
              {detail.fees.map((f) => (
                <Cell
                  key={f.feeKey}
                  label={f.label}
                  value={formatMoney(f.amount, cur)}
                />
              ))}
            </Section>
          )}

          {detail.costLines.length > 0 && (
            <Section title="Product cost">
              {detail.costLines.map((l, i) => (
                <Cell
                  key={i}
                  label={`#${l.productId} · ${l.kind} × ${l.qty}`}
                  value={formatMoney(l.lineCost, cur)}
                />
              ))}
            </Section>
          )}

          {detail.ledger.length > 0 && (
            <Section title="Ledger split" cols={2}>
              {detail.ledger.map((l, i) => (
                <Cell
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
            </Section>
          )}
        </div>
      )}
    </Modal>
  );
}
