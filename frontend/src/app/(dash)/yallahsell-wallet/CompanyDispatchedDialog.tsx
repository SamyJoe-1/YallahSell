"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";
import { formatMoney } from "@/lib/api/wallet";
import {
  fetchCompanyWalletDispatched,
  type CompanyWalletDispatched,
} from "@/lib/api/company-wallet";

/**
 * Orders in DIP of every merchant, or of the picked ones: COD, and the fees
 * delivery will bring us. Mount it only while open.
 */
export function CompanyDispatchedDialog({
  merchantIds,
  showIn,
  onClose,
}: {
  merchantIds: string[];
  showIn: string;
  onClose: () => void;
}) {
  const [data, setData] = React.useState<CompanyWalletDispatched | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    fetchCompanyWalletDispatched(merchantIds, showIn).then(
      (d) => !cancelled && setData(d),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [merchantIds, showIn]);

  const copy = (id: string): void => {
    void navigator.clipboard.writeText(id).then(
      () => notify.success("Copied"),
      () => undefined,
    );
  };

  const rows = data?.rows ?? [];
  const th =
    "sticky top-0 z-10 bg-[var(--surface-muted)] px-3 py-2 text-start text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]";
  const td = "px-3 py-2 text-[13px] tabular-nums";
  const ft =
    "border-t border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[13px] font-bold tabular-nums";

  return (
    <Modal open onClose={onClose} title="Dispatched Orders" size="lg" loading={!data && !failed}>
      <div className="max-h-[22rem] overflow-auto rounded-[var(--radius-md)] border border-[var(--border)]">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={th}>ID</th>
              <th className={th}>Merchant</th>
              <th className={`${th} text-end`}>COD</th>
              <th className={`${th} text-end`}>Fees</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.orderId}>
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
                <td className={td}>{r.merchantLabel}</td>
                <td className={`${td} text-end`}>{formatMoney(r.cod, r.currencyCode)}</td>
                <td className={`${td} text-end font-semibold text-[var(--color-success)]`}>
                  {formatMoney(r.fees, r.currencyCode)}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="px-3 py-6 text-center text-[13px] text-[var(--text-faint)]"
                >
                  {failed ? "Could not load the orders." : "No dispatched orders."}
                </td>
              </tr>
            )}
          </tbody>
          {/* The whole footer sticks, so several currencies stay readable. */}
          <tfoot className="sticky bottom-0 z-10">
            {(data?.totals ?? []).map((t) => (
              <tr key={t.currencyCode}>
                <td className={ft} colSpan={2}>
                  Total {t.currencyCode}{" "}
                  <span className="font-normal text-[var(--text-faint)]">({t.count})</span>
                </td>
                <td className={`${ft} text-end`}>{formatMoney(t.cod, t.currencyCode)}</td>
                <td className={`${ft} text-end text-[var(--color-success)]`}>
                  {formatMoney(t.fees, t.currencyCode)}
                </td>
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      {data && data.count > rows.length && (
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          Newest {rows.length.toLocaleString()} of {data.count.toLocaleString()}
        </p>
      )}
    </Modal>
  );
}
