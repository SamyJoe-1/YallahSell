"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard, Segmented } from "@/components/analytics/ChartCard";
import { RankTable } from "@/components/analytics/RankTable";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import { DonutChart, HeatMap, LineChart, SERIES } from "@/components/charts";
import { CountryFlag } from "@/lib/flag";
import { exportNotes, type Sheet } from "@/lib/analytics/export";
import {
  bucketTotals,
  categorySplit,
  channelBreakdown,
  cohortRetention,
  deviceSplit,
  marketTotals,
  type ChannelRow,
} from "@/lib/analytics/mock";
import { compact, delta, money, moneyCompact, pct, ratio } from "@/lib/analytics/format";

/**
 * ANALYTICS — the acquisition view.
 *
 * Reports is money, Insights is operations, this is DEMAND: where traffic comes
 * from, what it costs, what it converts into, and whether the buyers it brings
 * ever come back. The unit of analysis here is the visitor, not the order.
 */

type AcqMetric = "visits" | "orders" | "revenue";

const ACQ_META: Record<AcqMetric, { label: string; color: string; format: (n: number) => string }> = {
  visits: { label: "Visits", color: SERIES[4], format: compact },
  orders: { label: "Orders", color: SERIES[3], format: compact },
  revenue: { label: "Revenue", color: SERIES[0], format: moneyCompact },
};

export default function AnalyticsPage() {
  const data = useReportFilters();
  const { filters, range, buckets, rows, totals, prevTotals } = data;
  const [metric, setMetric] = React.useState<AcqMetric>("visits");

  const series = React.useMemo(() => bucketTotals(buckets, rows), [buckets, rows]);
  const channels = React.useMemo(
    () => channelBreakdown(filters.countries, range),
    [filters.countries, range],
  );
  const devices = React.useMemo(() => deviceSplit(filters.countries, range), [filters.countries, range]);
  const categories = React.useMemo(
    () => categorySplit(filters.countries, range),
    [filters.countries, range],
  );
  const cohorts = React.useMemo(
    () => cohortRetention(filters.countries, range),
    [filters.countries, range],
  );
  const markets = React.useMemo(
    () => marketTotals(filters.countries, range.days),
    [filters.countries, range.days],
  );

  const conversion = ratio(totals.orders, totals.visits);
  const prevConversion = ratio(prevTotals.orders, prevTotals.visits);
  const cartRate = ratio(totals.addToCart, totals.visits);
  const abandonment = 1 - ratio(totals.leads, Math.max(1, totals.checkout));
  const prevAbandonment = 1 - ratio(prevTotals.leads, Math.max(1, prevTotals.checkout));
  const rps = ratio(totals.revenue, totals.visits);
  const prevRps = ratio(prevTotals.revenue, prevTotals.visits);
  const cac = ratio(totals.adSpend, totals.delivered);
  const prevCac = ratio(prevTotals.adSpend, prevTotals.delivered);
  const roas = ratio(totals.revenue, totals.adSpend);

  const labels = buckets.map((b) => b.label);
  const cohortLabels = React.useMemo(
    () => cohorts[0]?.cells.map((_, i) => (i === 0 ? "M0" : `M${i}`)) ?? [],
    [cohorts],
  );

  const buildSheets = React.useCallback((): Sheet[] => {
    const notes = exportNotes("Analytics", filters, range);
    return [
      {
        name: "Channels",
        notes,
        columns: [
          { header: "Channel", width: 20 },
          { header: "Visits", width: 12, format: "int" },
          { header: "Orders", width: 11, format: "int" },
          { header: "Conversion", width: 13, format: "percent" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "Ad spend", width: 13, format: "money" },
          { header: "ROAS", width: 10, format: "int" },
          { header: "Revenue share", width: 15, format: "percent" },
        ],
        rows: channels.map((c) => [
          c.name,
          c.visits,
          c.orders,
          ratio(c.orders, c.visits),
          c.revenue,
          c.spend || null,
          c.spend > 0 ? Number(ratio(c.revenue, c.spend).toFixed(2)) : null,
          ratio(c.revenue, totals.revenue),
        ]),
      },
      {
        name: "Traffic daily",
        notes,
        columns: [
          { header: "Date", width: 12, format: "date" },
          { header: "Visits", width: 12, format: "int" },
          { header: "Add to cart", width: 13, format: "int" },
          { header: "Checkout", width: 12, format: "int" },
          { header: "Orders", width: 11, format: "int" },
          { header: "Conversion", width: 13, format: "percent" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "Revenue / visit", width: 15, format: "money" },
        ],
        rows: rows.map((r) => [
          r.date,
          r.visits,
          r.addToCart,
          r.checkout,
          r.orders,
          ratio(r.orders, r.visits),
          r.revenue,
          Number(ratio(r.revenue, r.visits).toFixed(3)),
        ]),
      },
      {
        name: "Geography",
        notes,
        columns: [
          { header: "Market", width: 22 },
          { header: "Code", width: 8 },
          { header: "Visits", width: 12, format: "int" },
          { header: "Orders", width: 11, format: "int" },
          { header: "Conversion", width: 13, format: "percent" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "Revenue / visit", width: 15, format: "money" },
        ],
        rows: markets.map((m) => [
          m.name,
          m.code,
          m.totals.visits,
          m.totals.orders,
          ratio(m.totals.orders, m.totals.visits),
          m.totals.revenue,
          Number(ratio(m.totals.revenue, m.totals.visits).toFixed(3)),
        ]),
      },
      {
        name: "Cohorts",
        notes,
        columns: [
          { header: "Cohort", width: 14 },
          { header: "Buyers", width: 11, format: "int" },
          ...cohortLabels.map((l) => ({ header: l, width: 9, format: "percent" as const })),
        ],
        rows: cohorts.map((c) => [c.cohort, c.size, ...c.cells]),
      },
      {
        name: "Categories",
        notes,
        columns: [
          { header: "Category", width: 20 },
          { header: "Revenue", width: 14, format: "money" },
          { header: "Share", width: 11, format: "percent" },
        ],
        rows: categories.map((c) => [c.name, c.value, ratio(c.value, totals.revenue)]),
      },
    ];
  }, [filters, range, rows, channels, markets, cohorts, cohortLabels, categories, totals]);

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Analytics"
        description="Where demand comes from and what it is worth — traffic, channel efficiency, geography and repeat behaviour."
        data={data}
        buildSheets={buildSheets}
        exportBase="Analytics"
      />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Visits"
          sub="storefront sessions"
          tone="sky"
          value={compact(totals.visits)}
          delta={delta(totals.visits, prevTotals.visits)}
          trend={series.map((t) => t.visits)}
          footnote={`${pct(cartRate)} reached a cart`}
        />
        <StatCard
          label="Conversion rate"
          sub="visit to order"
          tone="brand"
          value={pct(conversion, 2)}
          delta={delta(conversion, prevConversion)}
          trend={series.map((t) => ratio(t.orders, t.visits))}
          footnote={`${compact(totals.orders)} orders from ${compact(totals.visits)} visits`}
        />
        <StatCard
          label="Checkout abandonment"
          sub="started, never submitted"
          tone="danger"
          value={pct(abandonment)}
          delta={delta(abandonment, prevAbandonment)}
          invertDelta
          trend={series.map((t) => 1 - ratio(t.leads, Math.max(1, t.checkout)))}
          footnote={`${compact(Math.max(0, totals.checkout - totals.leads))} carts left on the form`}
        />
        <StatCard
          label="Revenue per visit"
          sub="delivered revenue"
          tone="success"
          value={money(rps, true)}
          delta={delta(rps, prevRps)}
          trend={series.map((t) => ratio(t.revenue, t.visits))}
          footnote={`ROAS ${roas.toFixed(2)}x on ${moneyCompact(totals.adSpend)} spend`}
        />
        <StatCard
          label="Acquisition cost"
          sub="per delivered order"
          tone="amber"
          value={money(cac, true)}
          delta={delta(cac, prevCac)}
          invertDelta
          trend={series.map((t) => ratio(t.adSpend, t.delivered))}
          footnote={`vs ${money(ratio(totals.revenue, totals.delivered), true)} average order`}
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3">
        <ChartCard
          title="Traffic and conversion"
          description="Volume against the rate it converts at. A traffic spike that flattens the orange line bought the wrong visitors."
          actions={
            <Segmented
              value={metric}
              onChange={setMetric}
              ariaLabel="Volume metric"
              options={[
                { value: "visits", label: "Visits" },
                { value: "orders", label: "Orders" },
                { value: "revenue", label: "Revenue" },
              ]}
            />
          }
        >
          <LineChart
            height={296}
            labels={labels}
            formatY={ACQ_META[metric].format}
            formatY2={(n) => `${(n * 100).toFixed(1)}%`}
            ariaLabel={`${ACQ_META[metric].label} and conversion rate`}
            series={[
              {
                key: "volume",
                label: ACQ_META[metric].label,
                values: series.map((t) => t[metric]),
                color: ACQ_META[metric].color,
                area: true,
                format: ACQ_META[metric].format,
              },
              {
                key: "conversion",
                label: "Conversion rate (right axis)",
                values: series.map((t) => ratio(t.orders, t.visits)),
                color: SERIES[2],
                axis: "right",
                format: (n) => pct(n, 2),
              },
            ]}
          />
        </ChartCard>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1.4fr_1fr]">
          <ChartCard
            title="Acquisition channels"
            description="Ranked by revenue. ROAS is blank for channels with no media spend — dividing by zero would crown them."
            footer="Organic and direct carry no spend, so they cannot be compared on ROAS. Compare them on revenue share instead."
          >
            <RankTable
              rows={channels}
              rowKey={(c: ChannelRow) => c.name}
              columns={[
                {
                  key: "channel",
                  label: "Channel",
                  render: (c: ChannelRow) => (
                    <span className="font-semibold text-[var(--text)]">{c.name}</span>
                  ),
                },
                {
                  key: "visits",
                  label: "Visits",
                  align: "end",
                  render: (c: ChannelRow) => <span className="tabular-nums">{compact(c.visits)}</span>,
                  bar: (c: ChannelRow) => c.visits,
                },
                {
                  key: "cr",
                  label: "CR",
                  align: "end",
                  render: (c: ChannelRow) => (
                    <span className="tabular-nums text-[var(--text-muted)]">
                      {pct(ratio(c.orders, c.visits), 2)}
                    </span>
                  ),
                },
                {
                  key: "spend",
                  label: "Spend",
                  align: "end",
                  render: (c: ChannelRow) =>
                    c.spend > 0 ? (
                      <span className="tabular-nums text-[var(--text-muted)]">{money(c.spend)}</span>
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">—</span>
                    ),
                },
                {
                  key: "roas",
                  label: "ROAS",
                  align: "end",
                  render: (c: ChannelRow) => {
                    if (c.spend <= 0) return <span className="text-[11px] text-[var(--text-muted)]">n/a</span>;
                    const r = ratio(c.revenue, c.spend);
                    return (
                      <span
                        className={
                          r >= 3
                            ? "font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
                            : r >= 1.8
                              ? "font-semibold tabular-nums text-amber-600 dark:text-amber-400"
                              : "font-semibold tabular-nums text-red-600 dark:text-red-400"
                        }
                      >
                        {r.toFixed(2)}x
                      </span>
                    );
                  },
                },
                {
                  key: "revenue",
                  label: "Revenue",
                  align: "end",
                  render: (c: ChannelRow) => (
                    <span className="font-bold tabular-nums text-[var(--text)]">{money(c.revenue)}</span>
                  ),
                  bar: (c: ChannelRow) => c.revenue,
                },
              ]}
            />
          </ChartCard>

          <div className="grid grid-cols-1 gap-3">
            <ChartCard title="Devices" description="Session share by device class.">
              <DonutChart
                size={150}
                format={compact}
                centerLabel="Sessions"
                ariaLabel="Sessions by device"
                data={devices.map((d, i) => ({
                  label: d.name,
                  value: d.value,
                  color: [SERIES[0], SERIES[4], SERIES[3]][i],
                }))}
              />
            </ChartCard>
            <ChartCard title="Revenue by category" description="Which shelves actually carry the window.">
              <DonutChart
                size={150}
                format={moneyCompact}
                centerValue={moneyCompact(totals.revenue)}
                centerLabel="Revenue"
                ariaLabel="Revenue by category"
                data={categories.map((c) => ({ label: c.name, value: c.value }))}
              />
            </ChartCard>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <ChartCard
            title="Repeat purchase cohorts"
            description="Of the buyers acquired in a month, what share bought again N months later."
            footer="Blank cells are months that have not happened yet — drawn empty rather than as 0%, which would invent a cliff."
          >
            <HeatMap
              values={cohorts.map((c) => c.cells)}
              rowLabels={cohorts.map((c) => c.cohort)}
              colLabels={cohortLabels}
              color="#8b5cf6"
              format={(n) => pct(n)}
              ariaLabel="Cohort retention"
            />
          </ChartCard>

          <ChartCard
            title="Geography"
            description="Traffic, conversion and yield per market — the yield column is what decides where the next ad dollar goes."
          >
            <RankTable
              ranked
              rows={markets}
              rowKey={(m) => m.code}
              limit={6}
              columns={[
                {
                  key: "market",
                  label: "Market",
                  render: (m) => (
                    <span className="flex items-center gap-2">
                      <CountryFlag code={m.code} size={16} className="rounded-[2px]" />
                      <span className="font-semibold text-[var(--text)]">{m.name}</span>
                    </span>
                  ),
                },
                {
                  key: "visits",
                  label: "Visits",
                  align: "end",
                  render: (m) => <span className="tabular-nums">{compact(m.totals.visits)}</span>,
                  bar: (m) => m.totals.visits,
                },
                {
                  key: "cr",
                  label: "CR",
                  align: "end",
                  render: (m) => (
                    <span className="tabular-nums text-[var(--text-muted)]">
                      {pct(ratio(m.totals.orders, m.totals.visits), 2)}
                    </span>
                  ),
                },
                {
                  key: "yield",
                  label: "Rev / visit",
                  align: "end",
                  render: (m) => (
                    <span className="font-bold tabular-nums text-[var(--text)]">
                      {money(ratio(m.totals.revenue, m.totals.visits), true)}
                    </span>
                  ),
                  bar: (m) => ratio(m.totals.revenue, m.totals.visits),
                },
                {
                  key: "revenue",
                  label: "Revenue",
                  align: "end",
                  render: (m) => (
                    <span className="tabular-nums text-[var(--text-muted)]">{money(m.totals.revenue)}</span>
                  ),
                },
              ]}
            />
          </ChartCard>
        </div>

        <ChartCard
          title="Funnel volumes over time"
          description="Visits, carts, checkouts and orders on one axis — the gaps between the lines are the leaks."
        >
          <LineChart
            height={252}
            labels={labels}
            formatY={compact}
            ariaLabel="Funnel volumes over time"
            series={[
              { key: "visits", label: "Visits", values: series.map((t) => t.visits), color: SERIES[4], area: true },
              { key: "cart", label: "Add to cart", values: series.map((t) => t.addToCart), color: SERIES[0] },
              { key: "checkout", label: "Checkout", values: series.map((t) => t.checkout), color: SERIES[3] },
              { key: "orders", label: "Orders", values: series.map((t) => t.orders), color: SERIES[1] },
            ]}
          />
        </ChartCard>
      </div>
    </div>
  );
}
