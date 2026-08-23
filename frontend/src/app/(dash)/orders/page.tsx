"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { notify } from "@/lib/notify";
import {
  fetchOrders,
  fetchOrderStatusCounts,
  formatMoney,
  STATUS_TONE,
  TYPE_LABEL,
  type OrderRow,
  type OrderStatus,
  type OrderType,
} from "@/lib/api/orders";

/**
 * Orders — the queue.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS SCREEN IS NOT BUILT ON <DataTable>
 * ─────────────────────────────────────────────────────────────────────────────
 * Every other list page is, and the consistency is worth a lot — so this needs
 * a reason. DataTable is offset-paginated: its `PageInfo` carries `total` and
 * `totalPages`, which means a COUNT(*) over the filtered set on every page.
 * Orders passes ten million rows inside a year at the volumes this platform is
 * built for, and that count costs more than the page it decorates.
 *
 * It also buys something nobody here uses. An admin browsing categories jumps
 * to page 4; a call-centre agent works the TOP of a queue and never navigates
 * to page 4,182. So the queue is keyset-paginated — "Load more" — and the
 * numbers people actually want live in the status tabs, where they come from a
 * separate 5-minute cache instead of being recomputed per page.
 *
 * Teaching DataTable a second pagination mode to serve one screen would put
 * fifteen working pages at risk for a page that does not want the feature.
 * The shared CELL components are reused, so this still reads as the same
 * dashboard.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THE ROW ANSWERS, IN THE ORDER AN AGENT ASKS IT
 * ─────────────────────────────────────────────────────────────────────────────
 *   1. WHO DO I CALL?      → client name + phone, the widest column
 *   2. WHERE IS IT?        → status pill
 *   3. HAVE WE TRIED?      → attempts, and a live no-answer streak called out
 *                            in amber once it is close to auto-cancelling
 *   4. WHAT IS IT WORTH?   → total
 */

const STATUS_TABS: Array<{ key: OrderStatus | "all"; labelKey: MessageKey }> = [
  { key: "all", labelKey: "orders.tab.all" },
  { key: "pending", labelKey: "status.pending" },
  { key: "processing", labelKey: "status.processing" },
  { key: "no_answer", labelKey: "status.no_answer" },
  { key: "confirmed", labelKey: "status.confirmed" },
  { key: "wfd", labelKey: "status.wfd" },
  { key: "dip", labelKey: "status.dip" },
  { key: "delivered", labelKey: "status.delivered" },
  { key: "returned", labelKey: "status.returned" },
  { key: "cancelled", labelKey: "status.cancelled" },
];

const TYPES: OrderType[] = [
  "drop_shipping",
  "call_center",
  "logistic",
  "full_operation",
];

/** Streak at which the order auto-cancels. Mirrors NO_ANSWER_STREAK_LIMIT. */
const STREAK_LIMIT = 9;

export default function OrdersPage() {
  const { t } = useI18n();
  const router = useAppRouter();

  const [status, setStatus] = React.useState<OrderStatus | "all">("all");
  const [type, setType] = React.useState<OrderType | "">("");
  const [phone, setPhone] = React.useState("");
  const [debouncedPhone, setDebouncedPhone] = React.useState("");

  const [rows, setRows] = React.useState<OrderRow[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [hasNext, setHasNext] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [counts, setCounts] = React.useState<Record<string, number>>({});

  // A keystroke per request would put the agent's search box straight onto the
  // phone index at typing speed. 300ms is below the threshold where the box
  // feels laggy and well above the rate at which anyone types.
  React.useEffect(() => {
    const id = setTimeout(() => setDebouncedPhone(phone.trim()), 300);
    return () => clearTimeout(id);
  }, [phone]);

  const filter = React.useMemo(
    () => ({
      status: status === "all" ? null : status,
      type: type || null,
      phone: debouncedPhone || null,
    }),
    [status, type, debouncedPhone],
  );

  // First page. Resets the accumulated list — a filter change is a new queue,
  // not more of the old one.
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchOrders({ ...filter, after: null })
      .then((page) => {
        if (cancelled) return;
        setRows(page.items);
        setCursor(page.pageInfo.endCursor);
        setHasNext(page.pageInfo.hasNext);
      })
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [filter]);

  // Counts ride their own request so the tab bar's 5-minute cache is never
  // invalidated by a page turn.
  React.useEffect(() => {
    fetchOrderStatusCounts({ type: filter.type, phone: filter.phone })
      .then((list) =>
        setCounts(Object.fromEntries(list.map((c) => [c.status, c.count]))),
      )
      .catch(() => setCounts({}));
  }, [filter.type, filter.phone]);

  const loadMore = React.useCallback(() => {
    if (!cursor || loading) return;
    setLoading(true);
    fetchOrders({ ...filter, after: cursor })
      .then((page) => {
        setRows((prev) => [...prev, ...page.items]);
        setCursor(page.pageInfo.endCursor);
        setHasNext(page.pageInfo.hasNext);
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setLoading(false));
  }, [cursor, loading, filter]);

  const total = React.useMemo(
    () => Object.values(counts).reduce((a, b) => a + b, 0),
    [counts],
  );

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-[var(--text-strong)]">
          {t("nav.orders")}
          <span className="ms-2 text-sm font-normal text-[var(--text-muted)]">
            {total}
          </span>
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t("orders.searchPhone")}
            inputMode="tel"
            className="h-9 w-48 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-primary-500"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as OrderType | "")}
            className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-primary-500"
          >
            <option value="">{t("orders.allTypes")}</option>
            {TYPES.map((ty) => (
              <option key={ty} value={ty}>
                {TYPE_LABEL[ty]}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Status tabs. The count comes from the cached aggregate, not from the
          page — which is why switching tabs does not re-count anything. */}
      <nav className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-2">
        {STATUS_TABS.map((tab) => {
          const active = status === tab.key;
          const n = tab.key === "all" ? total : (counts[tab.key] ?? 0);
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatus(tab.key)}
              className={
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors " +
                (active
                  ? "bg-primary-500 text-white"
                  : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]")
              }
            >
              {t(tab.labelKey)}
              <span className={active ? "ms-1.5 opacity-80" : "ms-1.5 opacity-60"}>
                {n}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-[var(--surface-muted)] text-start text-xs uppercase text-[var(--text-muted)]">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t("col.order")}</th>
              <th className="px-3 py-2 text-start font-medium">{t("col.client")}</th>
              <th className="px-3 py-2 text-start font-medium">{t("col.type")}</th>
              <th className="px-3 py-2 text-start font-medium">{t("col.status")}</th>
              <th className="px-3 py-2 text-end font-medium">{t("col.calls")}</th>
              <th className="px-3 py-2 text-end font-medium">{t("col.total")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => router.push(`/orders/${r.id}`)}
                className="cursor-pointer border-t border-[var(--border)] hover:bg-[var(--surface-muted)]"
              >
                <td className="px-3 py-2 font-medium">{r.reference}</td>
                <td className="px-3 py-2">
                  <span className="flex flex-col">
                    <span>{r.clientName}</span>
                    <span className="text-xs text-[var(--text-muted)]" dir="ltr">
                      {r.clientPhone}
                    </span>
                  </span>
                </td>
                <td className="px-3 py-2 text-xs text-[var(--text-muted)]">
                  {TYPE_LABEL[r.type]}
                </td>
                <td className="px-3 py-2">
                  <Pill tone={STATUS_TONE[r.status]}>{t(r.statusLabelKey)}</Pill>
                </td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {r.callAttempts}
                  {/* The streak is only worth showing when it is heading
                      somewhere: at 9 the order cancels itself. */}
                  {r.noAnswerStreak > 0 && (
                    <span
                      className={
                        r.noAnswerStreak >= STREAK_LIMIT - 2
                          ? "ms-1 text-warning"
                          : "ms-1 text-[var(--text-muted)]"
                      }
                      title={t("orders.noAnswerStreak")}
                    >
                      ({r.noAnswerStreak}/{STREAK_LIMIT})
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {formatMoney(r.grandTotal, r.currencyCode)}
                </td>
              </tr>
            ))}

            {!loading && rows.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-10 text-center text-sm text-[var(--text-muted)]"
                >
                  {t("orders.empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex justify-center">
        {hasNext ? (
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
          >
            {loading ? t("common.loading") : t("common.loadMore")}
          </button>
        ) : (
          rows.length > 0 && (
            <span className="text-xs text-[var(--text-muted)]">
              {t("orders.endOfQueue")}
            </span>
          )
        )}
      </div>
    </div>
  );
}
