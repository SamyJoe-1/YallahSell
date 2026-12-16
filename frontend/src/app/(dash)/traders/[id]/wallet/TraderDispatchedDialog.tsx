"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Pill } from "@/components/table/cells";
import { CountryFlag } from "@/lib/flag";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { formatMoney } from "@/lib/api/wallet";
import { fetchTraderDispatched, type TraderDispatched } from "@/lib/api/trader-wallet";

/** This trader's orders in WFD or DIP, with what each will pay. */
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
    "sticky top-0 z-10 bg-[var(--surface-muted)] px-3 py-2 text-start text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]";
  const td = "px-3 py-2 text-[13px] tabular-nums";
  const ft =
    "bg-[var(--surface-muted)] border-t border-[var(--border)] px-3 py-2 text-[13px] font-bold tabular-nums";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dispatching Orders"
      description="Due amounts are estimates until the order is delivered and paid."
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
                  <th className={th}>ID</th>
                  <th className={th}>Country</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-end`}>Pieces</th>
                  <th className={`${th} text-end`}>Due</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={`${r.orderId}:${r.currencyCode}:${i}`}>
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
                      <span className="inline-flex items-center gap-1.5">
                        <CountryFlag code={r.countryCode} />
                        {r.countryCode}
                      </span>
                    </td>
                    <td className={td}>
                      <Pill tone="warning">{r.status.toUpperCase()}</Pill>
                    </td>
                    <td className={`${td} text-end`}>{r.qty}</td>
                    <td className={`${td} text-end font-semibold`}>
                      {r.amount ? (
                        formatMoney(r.amount, r.currencyCode)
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
                      No dispatching orders.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                {data.totals.map((t) => (
                  <tr key={t.currencyCode ?? "none"}>
                    <td className={ft} colSpan={3}>
                      Total{" "}
                      <span className="font-normal text-[var(--text-faint)]">
                        ({t.count} {t.count === 1 ? "order" : "orders"})
                      </span>
                    </td>
                    <td className={`${ft} text-end`}>{t.qty}</td>
                    <td className={`${ft} text-end`}>
                      {t.amount ? formatMoney(t.amount, t.currencyCode) : "not set"}
                    </td>
                  </tr>
                ))}
              </tfoot>
            </table>
          </div>
          {data.rows.length >= 500 && orders > data.rows.length && (
            <p className="mt-2 text-xs text-[var(--text-faint)]">
              Showing the newest {data.rows.length}. The totals cover every order.
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
