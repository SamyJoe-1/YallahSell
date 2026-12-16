"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/table/cells";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { proofHref } from "@/lib/api/invoices";
import { formatMoney, formatUsd, WALLET_STATUS_TONE } from "@/lib/api/wallet";
import {
  correctTraderTxn,
  fetchTraderTxn,
  setTraderTxnStatus,
  type TraderTxnDetail,
  type TraderTxnRow,
  type TraderTxnStatus,
} from "@/lib/api/trader-wallet";

const TYPING_RE = /^\d{0,10}(\.\d{0,2})?$/;
const FIELD =
  "h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]";

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
      <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        {title}
      </h4>
      <table className="w-full text-[12px] tabular-nums">
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

function Line({
  label,
  value,
  strong,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <tr
      className={cn(
        "border-b border-[var(--border-subtle)] last:border-0",
        strong && "bg-[var(--surface-muted)] font-semibold",
      )}
    >
      <td className="px-2.5 py-1 text-[var(--text-muted)]">{label}</td>
      <td className="break-words px-2.5 py-1 text-end">{value}</td>
    </tr>
  );
}

/**
 * One trader transaction. The parent keys it by id, so each open is a fresh
 * mount. Staff with `traders.wallet.manage` can hold, reject, approve, or fix
 * the amount of an order's due.
 */
export function TraderTxnDrawer({
  open,
  txn,
  canManage,
  onClose,
  onChanged,
}: {
  open: boolean;
  txn: TraderTxnRow | null;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const router = useAppRouter();
  const [detail, setDetail] = React.useState<TraderTxnDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [amount, setAmount] = React.useState("");
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (!open || !txn) return;
    let cancelled = false;
    fetchTraderTxn(txn.id)
      .then((d) => !cancelled && setDetail(d))
      .catch((e: unknown) => !cancelled && setError(friendlyMessage(e).message));
    return () => {
      cancelled = true;
    };
  }, [open, txn]);

  const run = async (job: () => Promise<void>, done: string): Promise<void> => {
    setBusy(true);
    try {
      await job();
      notify.success(done);
      onChanged();
      onClose();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };
  const act = (status: TraderTxnStatus): void => {
    if (txn) void run(() => setTraderTxnStatus(txn.id, status), `Transaction ${status}.`);
  };

  const row = detail?.row ?? txn;
  const isOrder = row?.kind === "order";
  const cur = row?.currencyCode ?? "USD";
  const proof = proofHref(row?.proofUrl ?? null);
  const balance = (src: string | null, base: string): string =>
    src && detail?.balanceCurrency && detail.balanceCurrency !== "USD"
      ? `${formatMoney(src, detail.balanceCurrency)} (${formatUsd(base)})`
      : formatUsd(base);
  const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString() : "—");
  const review = canManage && detail?.canReview;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={!detail && !error}
      size="lg"
      title={
        <span className="flex flex-wrap items-center gap-2">
          {row?.label ?? "Transaction"}
          {row && <Pill tone={WALLET_STATUS_TONE[row.status]}>{row.status}</Pill>}
        </span>
      }
      footer={
        editing && detail ? (
          <div className="flex w-full justify-end gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(false)}>
              Back
            </Button>
            <Button
              size="sm"
              loading={busy}
              disabled={!(Number(amount) > 0) || reason.trim() === ""}
              onClick={() =>
                void run(
                  () => correctTraderTxn(detail.row.id, amount.replace(/\.$/, ""), reason.trim()),
                  "Amount corrected.",
                )
              }
            >
              Save correction
            </Button>
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="flex gap-2">
              <Button size="sm" variant="outline" onClick={onClose}>
                Close
              </Button>
              {canManage && detail?.canCorrect && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setAmount(detail.row.grossSrc);
                    setReason("");
                    setEditing(true);
                  }}
                >
                  Edit
                </Button>
              )}
              {txn && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    window.open(`/print/trader-wallet-txn/${txn.id}`, "_blank", "noopener")
                  }
                >
                  Print
                </Button>
              )}
            </span>
            {review && row && (
              <span className="flex gap-2">
                {isOrder && row.status !== "pending" && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => act("pending")}>
                    Hold
                  </Button>
                )}
                {row.status !== "rejected" && (
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => act("rejected")}>
                    Reject
                  </Button>
                )}
                {row.status !== "approved" && (
                  <Button size="sm" disabled={busy} onClick={() => act("approved")}>
                    Approve
                  </Button>
                )}
              </span>
            )}
          </div>
        )
      }
    >
      {error && <p className="text-sm text-danger">{error}</p>}
      {detail && editing && (
        <div className="space-y-3 text-sm">
          <p className="text-[var(--text-muted)]">
            The current transaction is rejected and replaced by a new one with the right amount.
          </p>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
              Right amount ({cur}) *
            </span>
            <input
              inputMode="decimal"
              autoFocus
              value={amount}
              onChange={(e) => TYPING_RE.test(e.target.value) && setAmount(e.target.value)}
              className={`${FIELD} tabular-nums`}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
              Reason *
            </span>
            <input
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              className={FIELD}
            />
          </label>
        </div>
      )}
      {detail && !editing && row && (
        <div className="space-y-2">
          <div className="grid gap-2 md:grid-cols-2">
            <Box title="Transaction">
              <Line label="Trader" value={`${detail.traderName} (${detail.traderCode})`} />
              {row.orderId && (
                <Line
                  label="Order"
                  value={
                    <button
                      type="button"
                      className="text-[var(--color-primary)] hover:underline"
                      onClick={() => {
                        onClose();
                        router.push(`/orders/${row.orderId}`);
                      }}
                    >
                      #{row.orderId}
                      {row.orderStatus ? ` · ${row.orderStatus}` : ""}
                    </button>
                  }
                />
              )}
              {row.countryName && <Line label="Country" value={row.countryName} />}
              <Line label="Date" value={when(row.createdAt)} />
              {detail.createdByLabel && <Line label="Recorded by" value={detail.createdByLabel} />}
              {row.decidedAt && (
                <Line
                  label="Reviewed"
                  value={[when(row.decidedAt), detail.decidedByLabel].filter(Boolean).join(" · ")}
                />
              )}
              {row.note && <Line label="Note" value={row.note} />}
              {proof && (
                <Line
                  label="Proof"
                  value={
                    <a
                      href={proof}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--color-primary)] hover:underline"
                    >
                      View attachment
                    </a>
                  }
                />
              )}
              {detail.replacesTxnId && <Line label="Replaces" value={`#${detail.replacesTxnId}`} />}
              {detail.replacedByTxnId && (
                <Line label="Replaced by" value={`#${detail.replacedByTxnId}`} />
              )}
            </Box>
            <Box title="Wallet balance">
              <Line
                label="Before"
                value={balance(detail.balanceBeforeSrc, detail.balanceBeforeBase)}
              />
              <Line
                label="Amount"
                value={
                  cur === "USD"
                    ? formatUsd(row.grossBase)
                    : `${formatMoney(row.grossSrc, cur)} (${formatUsd(row.grossBase)})`
                }
              />
              <Line
                strong
                label="After"
                value={balance(detail.balanceAfterSrc, detail.balanceAfterBase)}
              />
              {cur !== "USD" && row.kind !== "withdrawal" && (
                <Line label={`Exchange rate (${cur} per USD)`} value={String(Number(row.exchangeRate))} />
              )}
            </Box>
          </div>
          {row.details && (
            <Box title="Details">
              {row.details.map((d, i) => (
                <Line key={i} label={d.key} value={d.value} />
              ))}
            </Box>
          )}
          {detail.lines.length > 0 && (
            <Box title={`Products (${cur})`}>
              {detail.lines.map((l, i) => (
                <Line
                  key={i}
                  label={
                    <>
                      <span className="text-[var(--text-heading)]">
                        {l.title ?? `#${l.productId}`}
                      </span>{" "}
                      {l.skuCode ? `· ${l.skuCode} ` : ""}· {l.qty} × {formatMoney(l.unit)}
                    </>
                  }
                  value={formatMoney(l.total)}
                />
              ))}
            </Box>
          )}
        </div>
      )}
    </Modal>
  );
}
