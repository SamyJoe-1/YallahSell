"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { Pagination } from "@/components/table/Pagination";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { friendlyMessage } from "@/lib/useResource";
import { formatMoney } from "@/lib/api/wallet";
import { fetchTraderDelivered, type TraderDeliveredPage } from "@/lib/api/trader-wallet";

/**
 * This trader's delivered orders, under the same filters as the cards. About 10
 * rows are visible; the rest of the page scrolls.
 */
export function TraderDeliveredTable({
  query,
  refreshKey,
}: {
  /** The wallet's current filters (with `traderId`), as a query string. */
  query: string;
  refreshKey: number;
}) {
  const { t } = useI18n();
  const router = useAppRouter();
  const [paging, setPaging] = React.useState({ query, page: 1, perPage: 25 });
  // Other filters start again from the first page.
  const page = paging.query === query ? paging.page : 1;
  const { perPage } = paging;
  const [data, setData] = React.useState<TraderDeliveredPage | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams(query);
    q.set("page", String(page));
    q.set("perPage", String(perPage));
    fetchTraderDelivered(q)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => !cancelled && setError(friendlyMessage(e).message));
    return () => {
      cancelled = true;
    };
  }, [query, page, perPage, refreshKey]);

  const th =
    "sticky top-0 z-10 bg-[var(--surface-muted)] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]";
  const td = "border-t border-[var(--border)] px-3 py-2 align-middle text-[13px] tabular-nums";
  const ft =
    "sticky bottom-0 z-10 border-t border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[13px] font-bold tabular-nums";

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
      <h2 className="px-4 py-3 text-sm font-semibold text-[var(--text-heading)]">
        Delivered orders
        {data && (
          <span className="ms-2 font-normal text-[var(--text-faint)]">{data.pageInfo.total}</span>
        )}
      </h2>
      {error && <p className="px-4 pb-3 text-sm text-danger">{error}</p>}
      <div className="max-h-[34rem] overflow-auto border-t border-[var(--border)]">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={`${th} text-start`}>Reference</th>
              <th className={`${th} text-start`}>Products</th>
              <th className={`${th} text-end`}>Amount</th>
              <th className={`${th} text-start`}>Status</th>
              <th className={`${th} text-start`}>Date</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.orderId}>
                <td className={td}>
                  <button
                    type="button"
                    className="text-[var(--color-primary)] hover:underline"
                    onClick={() => router.push(`/orders?search=${r.orderId}&open=1`)}
                  >
                    #{r.orderId}
                  </button>
                </td>
                <td className={td}>
                  {r.items.map((i) => (
                    <span key={i.sku} className="block whitespace-nowrap" dir="ltr">
                      {i.sku} <span className="font-semibold text-[var(--color-warning)]">x{i.qty}</span>
                    </span>
                  ))}
                </td>
                <td
                  className={`${td} text-end font-semibold`}
                  style={{ color: r.paid ? "var(--color-success)" : "var(--color-warning)" }}
                >
                  {r.amounts.length ? (
                    r.amounts.map((a) => (
                      <span key={a.currencyCode} className="block whitespace-nowrap">
                        {formatMoney(a.amount, a.currencyCode)}
                      </span>
                    ))
                  ) : (
                    <span className="font-normal text-[var(--text-faint)]">not set</span>
                  )}
                </td>
                <td className={td}>
                  <Pill tone={r.paid ? "success" : "warning"}>{r.paid ? "Paid" : "Unpaid"}</Pill>
                </td>
                <td className={td}>
                  <span
                    className="block whitespace-nowrap text-xs text-[var(--text)]"
                    title={new Date(r.createdAt).toLocaleString()}
                  >
                    {new Date(r.createdAt).toLocaleDateString()}
                  </span>
                  <span
                    className="flex items-center gap-1 whitespace-nowrap text-[11px] text-[var(--text-body)]"
                    title={`Updated ${new Date(r.updatedAt).toLocaleString()}`}
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
                      <path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {new Date(r.updatedAt).toLocaleDateString()}
                  </span>
                </td>
              </tr>
            ))}
            {(!data || data.rows.length === 0) && !error && (
              <tr>
                <td colSpan={5} className={`${td} py-6 text-center text-[var(--text-faint)]`}>
                  {data ? "No delivered orders." : "Loading…"}
                </td>
              </tr>
            )}
          </tbody>
          {data && data.rows.length > 0 && (
            <tfoot>
              <tr>
                <td className={ft}>Total</td>
                <td className={ft}>
                  {data.totalPieces} {t("trader.pcs")}
                </td>
                <td className={`${ft} text-end`}>
                  {data.totalAmounts.length ? (
                    data.totalAmounts.map((a) => (
                      <span key={a.currencyCode} className="block whitespace-nowrap">
                        {formatMoney(a.amount, a.currencyCode)}
                      </span>
                    ))
                  ) : (
                    <span className="font-normal text-[var(--text-faint)]">not set</span>
                  )}
                </td>
                <td className={ft} colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {data && data.pageInfo.total > 0 && (
        <Pagination
          info={data.pageInfo}
          onPage={(p) => setPaging({ query, page: p, perPage })}
          onPerPage={(n) => setPaging({ query, page: 1, perPage: n })}
          perPageOptions={[25, 50, 100]}
          t={t}
        />
      )}
    </section>
  );
}
