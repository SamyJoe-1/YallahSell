"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { ChartCard } from "@/components/analytics/ChartCard";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import {
  WidgetStatCard,
  WorkingIcon,
  type CardWidget,
} from "@/components/analytics/WidgetStatCard";
import {
  ServerPagedTable,
  type ServerColumn,
  type ServerSort,
} from "@/components/analytics/ServerPagedTable";
import Link from "next/link";
import { Pill } from "@/components/table/cells";
import type { Sheet } from "@/lib/analytics/export";
import { fetchDialCodes } from "@/lib/api/geo";
import type { ReportFilterInput } from "@/lib/api/reports";
import { STATUS_KEY, STATUS_TONE, type OrderStatus } from "@/lib/api/orders";
import {
  fetchOperationPerformance,
  fetchOperationPerformanceOrders,
  type OperationPerformancePayload,
  type OpOrderRow,
  type OpOrdersPage,
  type OpOrdersScope,
  type OpOrdersSort,
} from "@/lib/api/operation-performance";
import { fmtSeconds, num, pct } from "@/lib/analytics/format";
import { useI18n } from "@/lib/i18n";

/**
 * OPERATION PERFORMANCE — how long each leg of an order takes.
 *
 * Same shell as `/insights` (header, filter bar, export) and the same filter
 * input, so a window here means exactly what it means there. It opens on the
 * CURRENT MONTH (not the shared "last 30 days").
 *
 * Three cards (Orders / Call Center / Logistic) answer "where does the time
 * go"; two server-paged tables list the orders behind them — finished, and
 * still open (latest modified first). Table durations are computed HERE from
 * the row timestamps: an open order's "so far" is measured against the API's
 * `serverNow`, never cached.
 */

const PAGE_SIZE = 25;

/** Seconds between two ISO timestamps; null when either end is missing. */
function between(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  return Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 1000);
}

function fmtDate(isoStr: string | null): string {
  if (!isoStr) return "—";
  return new Date(isoStr).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** One page of one table: its own sort + page, reset to page 1 when the filter moves. */
function useOrdersTable(
  scope: OpOrdersScope,
  filter: ReportFilterInput | null,
  defaultSort: ServerSort,
) {
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(PAGE_SIZE);
  const [sort, setSort] = React.useState<ServerSort>(defaultSort);
  const [data, setData] = React.useState<OpOrdersPage | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const filterKey = filter ? JSON.stringify(filter) : "";
  // Filters changed underneath us — back to page 1 (render-time adjustment,
  // same pattern as PagedTable: no flash of an empty page 9).
  const [lastKey, setLastKey] = React.useState(filterKey);
  if (lastKey !== filterKey) {
    setLastKey(filterKey);
    setPage(1);
  }

  React.useEffect(() => {
    if (!filter) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetchOperationPerformanceOrders(filter, {
      scope,
      page,
      pageSize,
      sort: sort.key as OpOrdersSort,
      dir: sort.dir,
    })
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e: Error) => {
        if (alive) setError(e.message || "Could not load the orders.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, scope, page, pageSize, sort.key, sort.dir]);

  return {
    data,
    loading,
    error,
    page,
    pageSize,
    sort,
    setPage,
    setPageSize: (s: number) => {
      setPageSize(s);
      setPage(1);
    },
    setSort: (s: ServerSort) => {
      setSort(s);
      setPage(1);
    },
  };
}

export default function OperationPerformancePage() {
  const { t } = useI18n();
  const data = useReportFilters({ defaultPreset: "this_month", orderIds: true });
  const { apiInput } = data;

  // Country codes → ids, same handshake as `/insights`.
  const [codeToId, setCodeToId] = React.useState<Map<string, number>>(new Map());
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => setCodeToId(new Map(list.map((d) => [d.code, d.countryId]))))
      .catch(() => undefined);
  }, []);
  const ready = apiInput.countryCodes.length === 0 || codeToId.size > 0;

  const filter: ReportFilterInput | null = React.useMemo(() => {
    if (!ready) return null;
    const countryIds = apiInput.countryCodes
      .map((c) => codeToId.get(c))
      .filter((n): n is number => typeof n === "number");
    return {
      from: apiInput.from,
      to: apiInput.to,
      dateField: apiInput.dateField,
      countryIds: countryIds.length ? countryIds : undefined,
      merchantId: apiInput.merchantId,
      productId: apiInput.productId,
      agentId: apiInput.agentId,
      orderIds: apiInput.orderIds?.length ? apiInput.orderIds : undefined,
    };
  }, [ready, apiInput, codeToId]);
  const filterKey = filter ? JSON.stringify(filter) : "";

  const [payload, setPayload] = React.useState<OperationPerformancePayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!filter) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetchOperationPerformance(filter)
      .then((p) => {
        if (alive) setPayload(p);
      })
      .catch((e: Error) => {
        if (alive) setError(e.message || "Could not load operation performance.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  const finished = useOrdersTable("FINISHED", filter, { key: "CREATED", dir: "DESC" });
  const open = useOrdersTable("OPEN", filter, { key: "UPDATED", dir: "DESC" });

  const o = payload?.orders;
  const cc = payload?.callCenter;
  const lg = payload?.logistic;
  const dash = "—";

  const ordersWidgets: CardWidget[] = [
    { key: "pending", label: "Pending", tone: "secondary", value: o ? num(o.pending) : dash },
    { key: "cancelled", label: "Cancelled", tone: "danger", value: o ? num(o.cancelled) : dash },
    {
      key: "active",
      label: "Active",
      tone: "primary",
      value: o ? num(o.active) : dash,
      icon: <WorkingIcon />,
    },
    { key: "completed", label: "Completed", tone: "success", value: o ? num(o.completed) : dash },
  ];

  const ccWidgets: CardWidget[] = [
    {
      key: "handling",
      label: "Handling",
      tone: "warning",
      value: fmtSeconds(cc?.handlingAvg),
    },
    {
      key: "confirmation",
      label: "Confirmation",
      tone: "success",
      value: fmtSeconds(cc?.confirmationAvg),
      sub: cc ? `${pct(cc.confirmationRate)} rate` : undefined,
      title: cc ? `${num(cc.confirmedCount)} confirmed` : undefined,
    },
    {
      key: "cancellation",
      label: "Cancellation",
      tone: "danger",
      value: fmtSeconds(cc?.cancellationAvg),
      sub: cc ? `${pct(cc.cancellationRate)} rate` : undefined,
      title: cc ? `${num(cc.cancelledCount)} cancelled` : undefined,
    },
  ];

  const lgWidgets: CardWidget[] = [
    {
      key: "handling",
      label: "Handling",
      tone: "warning",
      value: fmtSeconds(lg?.handlingAvg),
    },
    {
      key: "processing",
      label: "Processing",
      tone: "primary",
      value: fmtSeconds(lg?.processingAvg),
    },
    {
      key: "delivery",
      label: "Delivery",
      tone: "success",
      value: fmtSeconds(lg?.deliveryAvg),
    },
    {
      key: "payments",
      label: "Payments",
      tone: "info",
      value: fmtSeconds(lg?.paymentAvg),
    },
    {
      key: "return",
      label: "Return",
      tone: "danger",
      value: fmtSeconds(lg?.returnAvg),
      title: lg ? `${num(lg.returnedCount)} returned` : undefined,
    },
  ];

  /** Date and the time that leg took, on ONE line. */
  const stamp = (at: string | null, took: number | null): React.ReactNode =>
    at ? (
      <span className="whitespace-nowrap tabular-nums">
        {fmtDate(at)}
        <span className="text-[var(--text-muted)]"> · {fmtSeconds(took)}</span>
      </span>
    ) : (
      <span className="text-[var(--text-muted)]">{dash}</span>
    );

  const columnsFor = (
    scope: OpOrdersScope,
    serverNow: string | undefined,
  ): Array<ServerColumn<OpOrderRow>> => {
    const cols: Array<ServerColumn<OpOrderRow>> = [
      {
        key: "id",
        label: "ID",
        sortKey: "ID",
        width: "84px",
        render: (r) => (
          <Link
            href={`/orders?search=${r.id}&open=1`}
            className="font-semibold text-primary-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] dark:text-primary-300"
          >
            #{r.id}
          </Link>
        ),
      },
      {
        key: "created",
        label: "Creation",
        sortKey: "CREATED",
        render: (r) => <span className="tabular-nums">{fmtDate(r.createdAt)}</span>,
      },
      {
        key: "status",
        label: "Status",
        sortKey: "STATUS",
        render: (r) => {
          const s = r.status as OrderStatus;
          return (
            <Pill tone={STATUS_TONE[s] ?? "neutral"}>
              {STATUS_KEY[s] ? t(STATUS_KEY[s]) : r.status}
            </Pill>
          );
        },
      },
    ];
    cols.push(
      {
        key: "handling",
        label: "Handling",
        sortKey: "HANDLING",
        render: (r) => {
          // Finished: creation → end. Open: creation → now, so far.
          const took =
            scope === "FINISHED"
              ? between(r.createdAt, r.endedAt)
              : between(r.createdAt, serverNow ?? null);
          return (
            <span
              className={
                scope === "OPEN" && took != null
                  ? "font-semibold tabular-nums text-amber-600 dark:text-amber-300"
                  : "font-semibold tabular-nums"
              }
              title={scope === "OPEN" && took != null ? "so far" : undefined}
            >
              {fmtSeconds(took)}
            </span>
          );
        },
      },
      {
        key: "confirmation",
        label: "Confirmation",
        sortKey: "CONFIRMATION",
        render: (r) => stamp(r.confirmedAt, between(r.createdAt, r.confirmedAt)),
      },
      {
        key: "delivery",
        label: "Delivery",
        sortKey: "DELIVERY",
        render: (r) => stamp(r.deliveredAt, between(r.dipAt, r.deliveredAt)),
      },
      {
        key: "payment",
        label: "Payment",
        sortKey: "PAYMENT",
        render: (r) => stamp(r.paidAt, between(r.deliveredAt, r.paidAt)),
      },
    );
    return cols;
  };

  const buildSheets = React.useCallback((): Sheet[] => {
    if (!payload) return [];
    const notes = [
      `YallahSell — Operation performance`,
      `Window: ${apiInput.from} to ${apiInput.to} · date type ${apiInput.dateField}`,
      `Markets: ${apiInput.countryCodes.length ? apiInput.countryCodes.join(", ") : "All"}`,
      `Durations are averages over the orders that reached each leg.`,
      `Generated: ${new Date().toLocaleString("en-GB")}`,
    ];
    const p = payload;
    const rowsOf = (pg: OpOrdersPage | null, scope: OpOrdersScope) =>
      (pg?.rows ?? []).map((r) => [
        r.id,
        fmtDate(r.createdAt),
        r.status,
        fmtSeconds(
          scope === "FINISHED"
            ? between(r.createdAt, r.endedAt)
            : between(r.createdAt, pg?.serverNow ?? null),
        ),
        fmtDate(r.confirmedAt),
        fmtDate(r.deliveredAt),
        fmtDate(r.paidAt),
      ]);
    const orderCols = [
      { header: "ID", width: 10 },
      { header: "Creation", width: 20 },
      { header: "Status", width: 12 },
      { header: "Handling", width: 12 },
      { header: "Confirmed", width: 20 },
      { header: "Delivered", width: 20 },
      { header: "Paid", width: 20 },
    ];
    return [
      {
        name: "Summary",
        notes,
        columns: [
          { header: "Metric", width: 30 },
          { header: "Value", width: 16 },
          { header: "Basis", width: 30 },
        ],
        rows: [
          ["Orders", p.orders.total, ""],
          ["Pending", p.orders.pending, ""],
          ["Cancelled", p.orders.cancelled, "cancelled + duplicated"],
          ["Active", p.orders.active, ""],
          ["Completed", p.orders.completed, ""],
          ["Call centre — processing time", fmtSeconds(p.callCenter.processingAvg), `${p.callCenter.processingCount} orders`],
          ["Call centre — handling", fmtSeconds(p.callCenter.handlingAvg), `${p.callCenter.handlingCount} orders`],
          ["Call centre — confirmation", fmtSeconds(p.callCenter.confirmationAvg), `${pct(p.callCenter.confirmationRate)} rate`],
          ["Call centre — cancellation", fmtSeconds(p.callCenter.cancellationAvg), `${pct(p.callCenter.cancellationRate)} rate`],
          ["Logistic — processing time", fmtSeconds(p.logistic.processingAvg), `${p.logistic.processingCount} orders`],
          ["Logistic — handling", fmtSeconds(p.logistic.handlingAvg), `${p.logistic.handlingCount} orders`],
          ["Logistic — delivery", fmtSeconds(p.logistic.deliveryAvg), `${pct(p.logistic.deliveryRate)} DLV rate`],
          ["Logistic — payments", fmtSeconds(p.logistic.paymentAvg), `${p.logistic.paidCount} paid`],
          ["Logistic — return", fmtSeconds(p.logistic.returnAvg), `${pct(p.logistic.returnRate)} rate`],
        ],
      },
      { name: "Finished orders (page)", notes, columns: orderCols, rows: rowsOf(finished.data, "FINISHED") },
      { name: "Open orders (page)", notes, columns: orderCols, rows: rowsOf(open.data, "OPEN") },
    ];
  }, [payload, apiInput, finished.data, open.data]);

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Operation Performance"
        compact
        data={data}
        buildSheets={buildSheets}
        exportBase="Operation-performance"
      />


      {error && (
        <div className="mb-4 rounded-[var(--radius-lg)] border border-danger/40 bg-danger/10 px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      )}

      <div
        className={
          loading ? "pointer-events-none opacity-60 transition-opacity" : "transition-opacity"
        }
      >
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          <WidgetStatCard
            label="Orders"
            tone="brand"
            value={o ? num(o.total) : dash}
            widgets={ordersWidgets}
          />
          <WidgetStatCard
            label="Call Center"
            sub={cc ? `confirmation ${pct(cc.confirmationRate)}` : undefined}
            tone="violet"
            value={fmtSeconds(cc?.processingAvg)}
            widgets={ccWidgets}
          />
          <WidgetStatCard
            label="Logistic"
            sub={lg ? `DLV ${pct(lg.deliveryRate)}` : undefined}
            tone="sky"
            value={fmtSeconds(lg?.processingAvg)}
            widgets={lgWidgets}
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3">
        <ChartCard title="Finished orders">
          {finished.error ? (
            <p className="py-6 text-center text-[12.5px] text-danger">{finished.error}</p>
          ) : (
            <ServerPagedTable
              rows={finished.data?.rows ?? []}
              columns={columnsFor("FINISHED", finished.data?.serverNow)}
              rowKey={(r) => r.id}
              sort={finished.sort}
              onSortChange={finished.setSort}
              page={finished.page}
              pageSize={finished.pageSize}
              total={finished.data?.total ?? 0}
              onPageChange={finished.setPage}
              onPageSizeChange={finished.setPageSize}
              loading={finished.loading}
              noun="orders"
              empty="No finished orders in this window."
            />
          )}
        </ChartCard>

        <ChartCard title="Open orders">
          {open.error ? (
            <p className="py-6 text-center text-[12.5px] text-danger">{open.error}</p>
          ) : (
            <ServerPagedTable
              rows={open.data?.rows ?? []}
              columns={columnsFor("OPEN", open.data?.serverNow)}
              rowKey={(r) => r.id}
              sort={open.sort}
              onSortChange={open.setSort}
              page={open.page}
              pageSize={open.pageSize}
              total={open.data?.total ?? 0}
              onPageChange={open.setPage}
              onPageSizeChange={open.setPageSize}
              loading={open.loading}
              noun="orders"
              empty="No open orders in this window."
            />
          )}
        </ChartCard>
      </div>
    </div>
  );
}
