"use client";

import * as React from "react";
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

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-[13px]">
      <span className="text-[var(--text-faint)]">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3">
      <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        {title}
      </h4>
      {children}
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
      size="lg"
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
          <Section title="Transaction">
            <Row
              label="Amount (USD)"
              value={
                <strong style={{ color: "var(--color-success)" }}>
                  {formatUsd(detail.row.grossBase)}
                </strong>
              }
            />
            {detail.row.grossSrc && (
              <Row
                label="Amount (order currency)"
                value={formatMoney(detail.row.grossSrc, cur)}
              />
            )}
            <Row label="Kind" value={detail.row.kind} />
            <Row
              label="Created"
              value={new Date(detail.row.createdAt).toLocaleString()}
            />
            {detail.row.note && <Row label="Note" value={detail.row.note} />}
          </Section>

          {isOrder && detail.row.orderId && (
            <Section title="Order">
              <Row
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
                <Row label="Type" value={detail.orderType} />
              )}
              {detail.orderStatus && (
                <Row label="Status" value={detail.orderStatus} />
              )}
              <Row label="Epoch" value={detail.row.epoch} />
            </Section>
          )}

          {b && (
            <Section title={`Settlement (${cur})`}>
              <Row label="Primary total" value={formatMoney(b.primaryTotal, cur)} />
              <Row
                label="Primary cost"
                value={formatMoney(`-${b.primaryCostTotal}`, cur)}
              />
              <Row
                label="Delivery fee"
                value={formatMoney(`-${b.deliveryFee}`, cur)}
              />
              {Number(b.rtoFee) > 0 && (
                <Row label="RTO fee" value={formatMoney(`-${b.rtoFee}`, cur)} />
              )}
              <Row
                label="= Primary net"
                value={<strong>{formatMoney(b.primaryNet, cur)}</strong>}
              />
              <hr className="my-1.5 border-[var(--border-subtle)]" />
              <Row label="Lift total" value={formatMoney(b.liftTotal, cur)} />
              <Row
                label="Lift cost"
                value={formatMoney(`-${b.liftCostTotal}`, cur)}
              />
              <Row label="Lift profit" value={formatMoney(b.liftProfit, cur)} />
              {Number(b.freeGiftCost) > 0 && (
                <Row
                  label="Free-gift cost"
                  value={formatMoney(`-${b.freeGiftCost}`, cur)}
                />
              )}
              <Row
                label="= Marketer lift net"
                value={<strong>{formatMoney(b.marketerLiftNet, cur)}</strong>}
              />
              <hr className="my-1.5 border-[var(--border-subtle)]" />
              {Number(b.feesTotal) > 0 && (
                <Row
                  label="Fees charged"
                  value={formatMoney(`-${b.feesTotal}`, cur)}
                />
              )}
              <Row
                label="Payout"
                value={
                  <strong style={{ color: "var(--color-success)" }}>
                    {formatMoney(b.payout, cur)}
                  </strong>
                }
              />
              <Row label="FX rate (local per USD)" value={b.exchangeRate} />
            </Section>
          )}

          {detail.fees.length > 0 && (
            <Section title="Fee lines">
              {detail.fees.map((f) => (
                <Row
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
                <Row
                  key={i}
                  label={`#${l.productId} · ${l.kind} × ${l.qty}`}
                  value={formatMoney(l.lineCost, cur)}
                />
              ))}
            </Section>
          )}

          {detail.ledger.length > 0 && (
            <Section title="Ledger split">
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
            </Section>
          )}
        </div>
      )}
    </Modal>
  );
}
