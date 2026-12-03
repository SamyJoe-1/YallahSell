"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard, Segmented } from "@/components/analytics/ChartCard";
import { StatusBreakdown } from "@/components/analytics/StatusBreakdown";
import { BAND, RateCell } from "@/components/analytics/RateCell";
import { PagedTable, type PagedColumn } from "@/components/analytics/PagedTable";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import { BarChart, HeatMap, LineChart, RadialGauge, STATUS_COLOR } from "@/components/charts";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import type { Sheet } from "@/lib/analytics/export";
import { fetchDialCodes } from "@/lib/api/geo";
import { fetchAgent, type AgentRow } from "@/lib/api/agents-team";
import {
  fetchInsights,
  type InsightsPayload,
  type InsightsTrendBucket,
} from "@/lib/api/insights";
import {
  fetchAgentsPerformance,
  type AgentPerfDate,
  type AgentPerfPayload,
} from "@/lib/api/agents-performance";
import { liftFraction, compact, delta, fmtMoney, num, pct, signed } from "@/lib/analytics/format";
import { change, leadsText, ratio, rateOnly, withLift } from "@/lib/analytics/sheetText";
import { LiftLine } from "@/components/analytics/LiftLine";

/**
 * ANALYTICS (personal) — the agent/supervisor's own scorecard.
 *
 * `/insights` and `/agents-performance` are the staff-wide views (every agent,
 * ranked). This is the SAME two queries (`insights`, `agentsPerformance`),
 * forced server-side to `agentId = me.id` by the `reports.viewOwnAgent`
 * permission — one person's own orders, calls, rates and revenue. No new
 * chart/table primitives: every panel below is copy-pasted from those two
 * pages, minus the panels that only make sense when ranking MULTIPLE agents
 * (the call-center leaderboard, the agent scorecard, the agent-by-day table).
 */

const HOURS = Array.from({ length: 24 }, (_, h) => `${h}`.padStart(2, "0"));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type HeatMetric = "calls" | "answered";

export default function MyAnalyticsPage() {
  const user = useDashboardUser();
  // A team lead opens ONE agent's report from the Agents page
  // (`/analytics?agentId=<id>`). The id only selects WHOSE numbers to ask for —
  // the server decides whether the caller may see them (`agents.viewReports` +
  // the target being an agent-team account) and refuses otherwise, so a
  // hand-edited URL gets a "forbidden", never someone else's data.
  const agentParam = useSearchParams()?.get("agentId") ?? "";
  const viewingOther =
    /^[1-9]\d{0,17}$/.test(agentParam) && agentParam !== String(user?.id ?? "");
  const myId = viewingOther ? agentParam : user?.id;

  const [viewed, setViewed] = React.useState<AgentRow | null>(null);
  React.useEffect(() => {
    if (!viewingOther) {
      setViewed(null);
      return;
    }
    let live = true;
    fetchAgent(agentParam)
      .then((a) => live && setViewed(a))
      .catch(() => live && setViewed(null));
    return () => {
      live = false;
    };
  }, [viewingOther, agentParam]);
  const viewedName = viewed
    ? `${viewed.firstName} ${viewed.lastName}`.trim() || viewed.username
    : viewingOther
      ? `agent #${agentParam}`
      : null;

  const data = useReportFilters();
  const { apiInput } = data;
  const [heatMetric, setHeatMetric] = React.useState<HeatMetric>("calls");

  // Same country-code → id handshake as `/insights` and `/agents-performance`.
  const [codeToId, setCodeToId] = React.useState<Map<string, number>>(new Map());
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => setCodeToId(new Map(list.map((d) => [d.code, d.countryId]))))
      .catch(() => undefined);
  }, []);

  const countryIds = React.useMemo(
    () =>
      apiInput.countryCodes
        .map((c) => codeToId.get(c))
        .filter((n): n is number => typeof n === "number"),
    [apiInput.countryCodes, codeToId],
  );
  const codesReady = apiInput.countryCodes.length === 0 || codeToId.size > 0;
  const ready = codesReady && !!myId;

  const queryKey = JSON.stringify({
    from: apiInput.from,
    to: apiInput.to,
    df: apiInput.dateField,
    cc: countryIds,
    m: apiInput.merchantId ?? null,
    ag: apiInput.agencyId ?? null,
    p: apiInput.productId ?? null,
    t: apiInput.type ?? null,
    ts: apiInput.types ?? null,
    me: myId ?? null,
  });

  const [insightsPayload, setInsightsPayload] = React.useState<InsightsPayload | null>(null);
  const [insightsLoading, setInsightsLoading] = React.useState(true);
  const [insightsError, setInsightsError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!ready) return;
    let alive = true;
    setInsightsLoading(true);
    setInsightsError(null);
    fetchInsights({
      from: apiInput.from,
      to: apiInput.to,
      dateField: apiInput.dateField,
      countryIds: countryIds.length ? countryIds : undefined,
      merchantId: apiInput.merchantId,
      agencyId: apiInput.agencyId,
      productId: apiInput.productId,
      type: apiInput.type,
      types: apiInput.types,
      // Forced to the caller — this page never shows an Agent filter.
      agentId: myId,
    })
      .then((p) => {
        if (alive) setInsightsPayload(p);
      })
      .catch((e: Error) => {
        if (alive) setInsightsError(e.message || "Could not load your insights.");
      })
      .finally(() => {
        if (alive) setInsightsLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, ready]);

  const [agentPerfPayload, setAgentPerfPayload] = React.useState<AgentPerfPayload | null>(null);
  const [agentPerfLoading, setAgentPerfLoading] = React.useState(true);
  const [agentPerfError, setAgentPerfError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!ready) return;
    let alive = true;
    setAgentPerfLoading(true);
    setAgentPerfError(null);
    fetchAgentsPerformance({
      from: apiInput.from,
      to: apiInput.to,
      dateField: apiInput.dateField,
      countryIds: countryIds.length ? countryIds : undefined,
      merchantId: apiInput.merchantId,
      agencyId: apiInput.agencyId,
      productId: apiInput.productId,
      type: apiInput.type,
      types: apiInput.types,
      // Forced to the caller — this page never shows an Agent filter.
      agentId: myId,
    })
      .then((p) => {
        if (alive) setAgentPerfPayload(p);
      })
      .catch((e: Error) => {
        if (alive) setAgentPerfError(e.message || "Could not load your performance.");
      })
      .finally(() => {
        if (alive) setAgentPerfLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, ready]);

  const loading = insightsLoading || agentPerfLoading;
  const error = insightsError ?? agentPerfError;

  const curAP = agentPerfPayload?.displayCurrency ?? "USD";
  const curSymAP = agentPerfPayload?.displayCurrencySymbol ?? undefined;
  const mAP = (v: number | string, o?: { compact?: boolean }): string =>
    fmtMoney(v, curAP, { ...o, symbol: curSymAP });

  const s = insightsPayload?.summary;
  const sp = agentPerfPayload?.summary;
  const trend: InsightsTrendBucket[] = React.useMemo(
    () => insightsPayload?.trend ?? [],
    [insightsPayload],
  );
  const labels = React.useMemo(() => trend.map((b) => b.label), [trend]);
  const apTrend = React.useMemo(() => agentPerfPayload?.trend ?? [], [agentPerfPayload]);
  const byDate = React.useMemo(() => agentPerfPayload?.byDate ?? [], [agentPerfPayload]);

  const myOrders = React.useMemo(
    () => trend.reduce((sum, b) => sum + b.orders, 0),
    [trend],
  );

  /** The sparse call grid expanded to the full 7 x 24 the heat map draws. */
  const heat = React.useMemo(() => {
    const grid: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 0),
    );
    for (const c of insightsPayload?.callLoad ?? []) {
      if (c.weekday < 0 || c.weekday > 6 || c.hour < 0 || c.hour > 23) continue;
      grid[c.weekday][c.hour] = heatMetric === "calls" ? c.calls : c.answered;
    }
    return grid;
  }, [insightsPayload, heatMetric]);

  const resetKey = `${apiInput.from}|${apiInput.to}|${queryKey}`;

  const buildSheets = React.useCallback((): Sheet[] => {
    if (!insightsPayload || !agentPerfPayload) return [];
    const notes = [
      `YallahSell — My analytics`,
      viewingOther
        ? `Agent: ${viewedName}`
        : user
          ? `Agent: ${user.firstName} ${user.lastName} (@${user.username})`
          : undefined,
      `Window: ${apiInput.from} to ${apiInput.to} · date type ${apiInput.dateField}`,
      `Markets: ${apiInput.countryCodes.length ? apiInput.countryCodes.join(", ") : "All"}`,
      `Currency: ${agentPerfPayload.displayCurrencySymbol} (${agentPerfPayload.displayCurrency})${agentPerfPayload.converted ? " (converted)" : ""}`,
      `Generated: ${new Date().toLocaleString("en-GB")}`,
    ].filter((n): n is string => !!n);

    const sm = agentPerfPayload.summary;
    const si = insightsPayload.summary;
    const col = (header: string, width: number) => ({ header, width });
    const grid = (pick: (c: { calls: number; answered: number }) => number) =>
      WEEKDAYS.map((day, wd) => [
        day,
        ...Array.from({ length: 24 }, (_, hr) => {
          const cell = insightsPayload.callLoad.find((c) => c.weekday === wd && c.hour === hr);
          return cell ? pick(cell) : 0;
        }),
      ]);
    const gridCols = [
      { header: "Weekday (UTC)", width: 14 },
      ...HOURS.map((h) => ({ header: `${h}:00`, width: 8, format: "int" as const })),
    ];

    return [
      {
        name: "Overview",
        notes,
        columns: [col("Card", 20), col("Value", 16), col("Change", 11)],
        rows: [
          ["My orders", compact(myOrders), ""],
          ["Delivery rate", pct(sm.deliveryRate), change(sm.deliveryRate, sm.deliveryRatePrev)],
          ["Confirm rate", pct(sm.confirmRate), change(sm.confirmRate, sm.confirmRatePrev)],
          ["Answer rate", pct(sm.answerRate), change(sm.answerRate, sm.answerRatePrev)],
          ["Revenue", mAP(sm.revenue), change(Number(sm.revenue), Number(sm.revenuePrev))],
        ],
      },
      {
        name: "Order status breakdown",
        notes,
        columns: [col("Status", 28), col("Orders", 11), col("Share", 11)],
        rows: insightsPayload.statusGroups.flatMap((g) => [
          [g.label, num(g.count), pct(g.share)],
          ...g.children.map((c) => [`   ${c.label}`, num(c.count), pct(c.share)]),
        ]),
      },
      {
        name: "Operational health",
        notes,
        columns: [col("Gauge", 18), col("Value", 12)],
        rows: [
          ["Confirmation", pct(si.confirmationRate)],
          ["Delivery", pct(si.deliveryRate)],
          ["Answer rate", pct(si.answerRate)],
          ["Returns", pct(si.returnRate)],
        ],
      },
      {
        name: "Confirmation and delivery",
        notes,
        columns: [col("Period", 14), col("Confirmation rate", 18), col("Delivery rate", 14)],
        rows: insightsPayload.trend.map((b) => [
          b.label,
          rateOnly(b.confirmDenom > 0 ? b.confirmed / b.confirmDenom : 0, b.confirmDenom),
          rateOnly(b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0, b.deliveryDenom),
        ]),
      },
      {
        name: "Fulfilment outcomes",
        notes,
        columns: [col("Period", 14), col("Delivered", 12), col("In transit", 12), col("Returned", 12)],
        rows: insightsPayload.trend.map((b) => [b.label, b.delivered, b.inTransit, b.returned]),
      },
      { name: "Phones ring - All contacts", notes, columns: gridCols, rows: grid((c) => c.calls) },
      { name: "Phones ring - Answered", notes, columns: gridCols, rows: grid((c) => c.answered) },
      {
        name: "My daily performance",
        notes,
        columns: [
          col("Date", 12), col("Leads", 30), col("Confirmation", 18), col("Cancellation", 18),
          col("Delivery", 18), col("Return", 18), col("Expected Revenue", 34), col("Sales", 16),
        ],
        rows: byDate.map((d) => [
          d.date,
          leadsText(d.orders, d.hold, d.delayed),
          ratio(d.confirmed, d.confirmDenom, d.confirmRate),
          ratio(d.cancelled, d.orders, d.orders > 0 ? d.cancelled / d.orders : 0),
          ratio(d.delivered, d.deliveryDenom, d.deliveryRate),
          ratio(d.returned, d.deliveryDenom, d.deliveryDenom > 0 ? d.returned / d.deliveryDenom : 0),
          withLift(mAP, d.expectedRevenue, d.expectedLift),
          mAP(d.sales),
        ]),
      },
    ];
  }, [insightsPayload, agentPerfPayload, apiInput, myOrders, byDate, user, viewingOther, viewedName, mAP]);

  const dateColumns: Array<PagedColumn<AgentPerfDate>> = [
    {
      key: "date",
      label: "Date",
      width: "8rem",
      sortValue: (d) => d.date,
      render: (d) => <span className="font-semibold text-[var(--text)]">{d.date}</span>,
    },
    {
      key: "leads",
      label: "Leads",
      align: "end",
      sortValue: (d) => d.orders,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">{num(d.orders)}</span>
          <span className="whitespace-nowrap text-[10.5px] font-semibold">
            <span style={{ color: "#f97316" }}>Hold: {num(d.hold)}</span>
            <span className="text-[var(--text-muted)]"> · </span>
            <span className="text-amber-600 dark:text-amber-400">Delayed: {num(d.delayed)}</span>
          </span>
        </span>
      ),
      bar: (d) => d.orders,
    },
    {
      key: "confirmed",
      label: "Confirmation",
      align: "end",
      sortValue: (d) => d.confirmed,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(d.confirmed)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.confirmDenom)}</span>
          </span>
          <RateCell value={d.confirmRate} denom={d.confirmDenom} kind="confirmation" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "cancelled",
      label: "Cancellation",
      align: "end",
      sortValue: (d) => d.cancelled,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(d.cancelled)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.orders)}</span>
          </span>
          <RateCell value={d.orders > 0 ? d.cancelled / d.orders : 0} denom={d.orders} kind="rto" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "delivered",
      label: "Delivery",
      align: "end",
      sortValue: (d) => d.delivered,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(d.delivered)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.deliveryDenom)}</span>
          </span>
          <RateCell value={d.deliveryRate} denom={d.deliveryDenom} kind="delivery" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "returned",
      label: "Return",
      align: "end",
      sortValue: (d) => d.returned,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(d.returned)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.deliveryDenom)}</span>
          </span>
          <RateCell value={d.deliveryDenom > 0 ? d.returned / d.deliveryDenom : 0} denom={d.deliveryDenom} kind="rto" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "expected",
      label: "Expected Revenue",
      align: "end",
      sortValue: (d) => Number(d.expectedRevenue),
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-semibold tabular-nums text-[var(--text-muted)]">{mAP(d.expectedRevenue)}</span>
          <LiftLine lift={d.expectedLift} revenue={d.expectedRevenue} m={mAP} />
        </span>
      ),
      bar: (d) => Number(d.expectedRevenue),
    },
    {
      key: "sales",
      label: "Sales",
      align: "end",
      sortValue: (d) => Number(d.sales),
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-bold tabular-nums text-[var(--text)]">{mAP(d.sales)}</span>
        </span>
      ),
      bar: (d) => Number(d.sales),
    },
  ];

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Analytics"
        compact
        data={data}
        buildSheets={buildSheets}
        exportBase="My-analytics"
        // No server document matches this page, so PDF = the print layout of what is on screen.
        printPdf
      />

      {viewingOther && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-[13px]">
          <span>
            Viewing the analytics of <strong>{viewedName}</strong>
          </span>
          <Link href="/agents" className="font-semibold text-[var(--color-primary)] hover:underline">
            ← Back to Agents
          </Link>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-[var(--radius-lg)] border border-danger/40 bg-danger/10 px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      )}

      <div
        className={
          loading
            ? "pointer-events-none opacity-60 transition-opacity"
            : "transition-opacity"
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label="My orders"
            sub="this window"
            tone="brand"
            hasDelta={false}
            value={insightsPayload ? compact(myOrders) : "—"}
            trend={trend.map((b) => b.orders)}
            trendLabels={labels}
            format={compact}
          />
          <StatCard
            label="Delivery rate"
            sub="wfd/dip/delivered/returned"
            tone="success"
            value={sp ? pct(sp.deliveryRate) : "—"}
            delta={sp ? delta(sp.deliveryRate, sp.deliveryRatePrev) : null}
            trend={apTrend.map((b) => (b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0))}
            trendLabels={labels}
            format={(n) => pct(n)}
          />
          <StatCard
            label="Confirm rate"
            sub="excl. duplicated/pending/logistic"
            tone="violet"
            value={sp ? pct(sp.confirmRate) : "—"}
            delta={sp ? delta(sp.confirmRate, sp.confirmRatePrev) : null}
            trend={apTrend.map((b) => (b.confirmDenom > 0 ? b.confirmed / b.confirmDenom : 0))}
            trendLabels={labels}
            format={(n) => pct(n)}
          />
          <StatCard
            label="Answer rate"
            sub="sent excluded"
            tone="sky"
            value={sp ? pct(sp.answerRate) : "—"}
            delta={sp ? delta(sp.answerRate, sp.answerRatePrev) : null}
            trend={apTrend.map((b) => (b.answered + b.noAnswer > 0 ? b.answered / (b.answered + b.noAnswer) : 0))}
            trendLabels={labels}
            format={(n) => pct(n)}
          />
          <StatCard
            label="Revenue"
            sub="delivered"
            tone="amber"
            value={sp ? mAP(sp.revenue, { compact: true }) : "—"}
            delta={sp ? delta(Number(sp.revenue), Number(sp.revenuePrev)) : null}
            trend={apTrend.map((b) => Number(b.revenue))}
            trendLabels={labels}
            format={(n) => mAP(n, { compact: true })}
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-[1fr_1.15fr]">
          <ChartCard title="Order status breakdown">
            <StatusBreakdown
              groups={insightsPayload?.statusGroups ?? []}
              loading={loading}
            />
          </ChartCard>

          <div className="grid grid-cols-1 gap-3">
            <ChartCard title="Operational health">
              <div className="grid grid-cols-2 gap-3 py-1 sm:grid-cols-4">
                <RadialGauge
                  value={s?.confirmationRate ?? 0}
                  label="Confirmation"
                  caption="higher is better"
                  thresholds={{ bad: BAND.bad, good: BAND.good }}
                />
                <RadialGauge
                  value={s?.deliveryRate ?? 0}
                  label="Delivery"
                  caption="higher is better"
                  thresholds={{ bad: BAND.bad, good: BAND.good }}
                />
                <RadialGauge
                  value={s?.answerRate ?? 0}
                  label="Answer rate"
                  caption="sent excluded"
                  thresholds={{ bad: BAND.bad, good: BAND.good }}
                />
                <RadialGauge
                  value={s?.returnRate ?? 0}
                  label="Returns"
                  caption="lower is better"
                  invert
                  thresholds={{ good: BAND.bad, bad: BAND.good }}
                />
              </div>
            </ChartCard>

            <ChartCard title="Confirmation and delivery over time">
              <LineChart
                height={188}
                labels={labels}
                formatY={(n) => `${(n * 100).toFixed(0)}%`}
                ariaLabel="Confirmation and delivery rate over time"
                series={[
                  {
                    key: "confirm",
                    label: "Confirmation rate",
                    values: trend.map((b) => (b.confirmDenom > 0 ? b.confirmed / b.confirmDenom : 0)),
                    color: STATUS_COLOR.confirmed,
                    area: true,
                    format: (n) => pct(n),
                  },
                  {
                    key: "delivery",
                    label: "Delivery rate",
                    values: trend.map((b) => (b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0)),
                    color: STATUS_COLOR.delivered,
                    format: (n) => pct(n),
                  },
                ]}
              />
            </ChartCard>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3">
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <ChartCard title="Fulfilment outcomes">
              <BarChart
                height={236}
                stacked
                labels={labels}
                formatY={compact}
                ariaLabel="Parcel outcomes per period"
                series={[
                  {
                    key: "delivered",
                    label: "Delivered",
                    values: trend.map((b) => b.delivered),
                    color: STATUS_COLOR.delivered,
                  },
                  {
                    key: "transit",
                    label: "In transit",
                    values: trend.map((b) => b.inTransit),
                    color: STATUS_COLOR.shipped,
                  },
                  {
                    key: "returned",
                    label: "Returned",
                    values: trend.map((b) => b.returned),
                    color: STATUS_COLOR.returned,
                  },
                ]}
              />
            </ChartCard>

            <ChartCard
              title="When the phones ring"
              actions={
                <Segmented
                  value={heatMetric}
                  onChange={setHeatMetric}
                  ariaLabel="Heat map metric"
                  options={[
                    { value: "calls", label: "All contacts" },
                    { value: "answered", label: "Answered" },
                  ]}
                />
              }
            >
              <HeatMap
                values={heat}
                rowLabels={WEEKDAYS}
                colLabels={HOURS}
                colLabelStep={2}
                format={(n) =>
                  heatMetric === "calls"
                    ? `${num(n)} contacts logged`
                    : `${num(n)} answered`
                }
                ariaLabel="My contacts logged by hour and weekday, UTC"
              />
            </ChartCard>
          </div>

          <ChartCard title="My daily performance">
            <PagedTable
              rows={byDate}
              columns={dateColumns}
              rowKey={(d) => d.date}
              defaultSort={{ key: "date", dir: "desc" }}
              defaultPageSize={10}
              minWidth={720}
              noun="days"
              resetKey={resetKey}
              empty="No day in this window."
            />
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
