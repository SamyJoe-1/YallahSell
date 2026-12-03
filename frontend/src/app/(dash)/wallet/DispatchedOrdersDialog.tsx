"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";
import {
  fetchWalletDispatched,
  formatMoney,
  type WalletDispatchedRow,
  type WalletDispatchedTotal,
} from "@/lib/api/wallet";

const dueOf = (cod: string, fees: string): number => Number(cod) - Number(fees);
const dueColor = (n: number): string =>
  n < 0 ? "var(--color-danger)" : "var(--color-success)";

/** "Dispatched Orders": this wallet's DIP orders — id, COD, fees, due COD. */
export function DispatchedOrdersDialog({
  open,
  userId,
  onClose,
}: {
  open: boolean;
  userId: string | null;
  onClose: () => void;
}) {
  const [rows, setRows] = React.useState<WalletDispatchedRow[]>([]);
  const [totals, setTotals] = React.useState<WalletDispatchedTotal[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetchWalletDispatched(userId)
      .then((d) => {
        if (cancelled) return;
        setRows(d.rows);
        setTotals(d.totals);
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
        setTotals([]);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  const copy = (id: string): void => {
    void navigator.clipboard.writeText(id).then(
      () => notify.success("Copied"),
      () => undefined,
    );
  };

  const th =
    "sticky top-0 z-10 bg-[var(--surface-muted)] px-3 py-2 text-start text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]";
  const td = "px-3 py-2 text-[13px] tabular-nums";

  return (
    <Modal open={open} onClose={onClose} title="Dispatched Orders" size="lg" loading={loading}>
      {/* 8 rows visible (≈ 36px each + header + footer); only this box scrolls. */}
      <div className="max-h-[22rem] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)]">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={th}>ID</th>
              <th className={`${th} text-end`}>COD</th>
              <th className={`${th} text-end`}>Fees</th>
              <th className={`${th} text-end`}>Due COD</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const due = dueOf(r.cod, r.fees);
              return (
                <tr key={r.orderId} className="border-t border-[var(--border)]">
                  <td className={td}>
                    <button
                      type="button"
                      onClick={() => copy(r.orderId)}
                      title="Copy"
                      className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-semibold text-[var(--color-primary)] hover:bg-[var(--surface)]"
                    >
                      {r.orderId}
                    </button>
                  </td>
                  <td className={`${td} text-end`}>{formatMoney(r.cod, r.currencyCode)}</td>
                  <td className={`${td} text-end`}>{formatMoney(r.fees, r.currencyCode)}</td>
                  <td
                    className={`${td} text-end font-semibold`}
                    style={{ color: dueColor(due) }}
                  >
                    {formatMoney(due.toFixed(2), r.currencyCode)}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-[13px] text-[var(--text-faint)]">
                  No dispatched orders.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            {totals.map((t) => {
              const due = dueOf(t.cod, t.fees);
              const ft =
                "sticky bottom-0 z-10 bg-[var(--surface-muted)] border-t border-[var(--border)] px-3 py-2 text-[13px] font-bold tabular-nums";
              return (
                <tr key={t.currencyCode}>
                  <td className={ft}>
                    Total <span className="font-normal text-[var(--text-faint)]">({t.count})</span>
                  </td>
                  <td className={`${ft} text-end`}>{formatMoney(t.cod, t.currencyCode)}</td>
                  <td className={`${ft} text-end`}>{formatMoney(t.fees, t.currencyCode)}</td>
                  <td className={`${ft} text-end`} style={{ color: dueColor(due) }}>
                    {formatMoney(due.toFixed(2), t.currencyCode)}
                  </td>
                </tr>
              );
            })}
          </tfoot>
        </table>
      </div>
    </Modal>
  );
}
