"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/table/cells";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { formatMoney } from "@/lib/api/wallet";
import { fetchTraderDispatched, type TraderDispatched } from "@/lib/api/trader-wallet";

/** This trader's unpaid orders in WFD, DIP or delivered (delivered first). Estimates only. */
export function TraderDispatchedDialog({
  open,
  traderId,
  onClose,
}: {
  open: boolean;
  traderId: number;
  onClose: () => void;
}) {
  const [data, setData] = React.useState<TraderDispatched | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setData(null);
      setError(null);
    });
    fetchTraderDispatched(traderId)
      .then((d) => !cancelled && setData(d))
      .catch((e: unknown) => !cancelled && setError(friendlyMessage(e).message));
    return () => {
      cancelled = true;
    };
  }, [open, traderId]);

  const copy = (id: string): void =>
    void navigator.clipboard.writeText(id).then(
      () => notify.success("Copied"),
      () => undefined,
    );
  const orders = data?.totals.reduce((n, t) => n + t.count, 0) ?? 0;
  const th =
    "sticky top-0 z-10 bg-[var(--surface-muted)] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]";
  const td = "px-3 py-2 text-[13px] tabular-nums";
  const ft =
    "sticky bottom-0 z-10 bg-[var(--surface-muted)] border-t border-[var(--border)] px-3 py-2 text-[13px] font-bold tabular-nums";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Transit Orders"
      description="Unpaid orders only. Due amounts are estimates."
      size="lg"
      loading={!data && !error}
    >
      {error && <p className="text-sm text-danger">{error}</p>}
      {data && (
        <>
          <div className="max-h-[22rem] overflow-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className={`${th} text-start`}>ID</th>
                  <th className={`${th} text-start`}>Product</th>
                  <th className={`${th} text-end`}>Qty</th>
                  <th className={`${th} text-start`}>Status</th>
                  <th className={`${th} text-end`}>Due (estimated)</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.orderId}>
                    <td className={td}>
                      <button
                        type="button"
                        title="Copy"
                        onClick={() => copy(r.orderId)}
                        className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-semibold text-[var(--color-primary)] hover:bg-[var(--surface)]"
                      >
                        {r.orderId}
                      </button>
                    </td>
                    <td className={td}>
                      {r.items.map((i) => (
                        <div key={i.sku} dir="ltr">
                          {i.sku}
                        </div>
                      ))}
                    </td>
                    <td className={`${td} text-end`}>
                      {r.items.map((i) => (
                        <div key={i.sku}>{i.qty}</div>
                      ))}
                    </td>
                    <td className={td}>
                      <Pill tone={r.status === "delivered" ? "success" : "warning"}>
                        {r.status.toUpperCase()}
                      </Pill>
                    </td>
                    <td className={`${td} text-end font-semibold`}>
                      {r.amounts.length ? (
                        r.amounts.map((a) => (
                          <div key={a.currencyCode}>{formatMoney(a.amount, a.currencyCode)}</div>
                        ))
                      ) : (
                        <span className="font-normal text-[var(--text-faint)]">not set</span>
                      )}
                    </td>
                  </tr>
                ))}
                {data.rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-center text-[13px] text-[var(--text-faint)]"
                    >
                      No unpaid orders in transit.
                    </td>
                  </tr>
                )}
              </tbody>
              {data.totals.length > 0 && (
                <tfoot>
                  <tr>
                    <td className={ft} colSpan={2}>
                      Total{" "}
                      <span className="font-normal text-[var(--text-faint)]">
                        ({orders} {orders === 1 ? "order" : "orders"})
                      </span>
                    </td>
                    <td className={`${ft} text-end`}>
                      {data.totals.reduce((n, t) => n + t.qty, 0)}
                    </td>
                    <td className={ft} />
                    <td className={`${ft} text-end`}>
                      {data.totals.some((t) => t.amount)
                        ? data.totals.map(
                            (t) =>
                              t.amount && (
                                <div key={t.currencyCode}>{formatMoney(t.amount, t.currencyCode)}</div>
                              ),
                          )
                        : "not set"}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {data.rows.length >= 500 && orders > data.rows.length && (
            <p className="mt-2 text-xs text-[var(--text-faint)]">
              Showing {data.rows.length} of {orders} orders. The totals cover every order.
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
