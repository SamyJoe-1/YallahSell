"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard, Segmented } from "@/components/analytics/ChartCard";
import { RankTable, type RankColumn } from "@/components/analytics/RankTable";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import { BarChart, DonutChart, LineChart, SERIES, STATUS_COLOR } from "@/components/charts";
import { CountryFlag } from "@/lib/flag";
import { exportNotes, type Sheet } from "@/lib/analytics/export";
import { bucketTotals, marketTotals, topProducts, type ProductRow } from "@/lib/analytics/mock";
import { bucketize } from "@/lib/analytics/range";
import { compact, delta, money, moneyCompact, num, pct, ratio } from "@/lib/analytics/format";

/**
 * REPORTS — the money view. What the business did in a window, in the shape a
 * stakeholder expects to receive it: headline figures, the trend behind them,
 * the breakdown that explains them, and an export that carries all three.
 *
 * PROTOTYPE: every number comes from `lib/analytics/mock.ts`. The page reads
 * one hook (`useReportFilters`) and derives everything else, so wiring it to
 * the API is a change inside that hook and nothing else on this file.
 */

type TrendMetric = "revenue" | "orders" | "delivered";

const TREND_META: Record<TrendMetric, { label: string; color: string; format: (n: number) => string }> = {
  revenue: { label: "Revenue", color: SERIES[0], format: moneyCompact },
  orders: { label: "Orders", color: SERIES[3], format: compact },
  delivered: { label: "Delivered", color: STATUS_COLOR.delivered, format: compact },
};

export default function ReportsPage() {
  const data = useReportFilters();
  const { filters, range, prevRange, buckets, rows, prevRows, totals, prevTotals } = data;
  const [metric, setMetric] = React.useState<TrendMetric>("revenue");

  const series = React.useMemo(() => bucketTotals(buckets, rows), [buckets, rows]);
  /**
   * The comparison window is bucketed on ITS OWN calendar, then plotted against
   * the current window's labels. Both windows are the same length, so bucket i
   * of one is genuinely the counterpart of bucket i of the other — which is the
   * only way "vs previous period" means anything on a chart.
   */
  const prevSeries = React.useMemo(
    () => bucketTotals(bucketize(prevRange), prevRows),
    [prevRange, prevRows],
  );

  const markets = React.useMemo(
    () => marketTotals(filters.countries, range.days),
    [filters.countries, range.days],
  );
  const products = React.useMemo(() => topProducts(filters.countries, range), [filters.countries, range]);

  const aov = ratio(totals.revenue, totals.delivered);
  const prevAov = ratio(prevTotals.revenue, prevTotals.delivered);
  const netMargin = totals.revenue - totals.cogs - totals.shippingCost - totals.adSpend;
  const prevNet = prevTotals.revenue - prevTotals.cogs - prevTotals.shippingCost - prevTotals.adSpend;
  const deliveryRate = ratio(totals.delivered, totals.delivered + totals.returned);

  const labels = buckets.map((b) => b.label);

  const buildSheets = React.useCallback((): Sheet[] => {
    const notes = exportNotes("Reports", filters, range);

    /**
     * One row per headline metric. The unit lives in its own column rather
     * than in a per-row cell format: a spreadsheet column carries ONE number
     * format, so mixing dollars and order counts down a single column would
     * print "$12,431.00 orders". A reader (and a pivot table) can filter on
     * the unit; a mislabelled currency they cannot recover from.
     */
    const line = (
      metricName: string,
      unit: string,
      current: number,
      previous: number,
    ): Array<string | number | null> => [
      metricName,
      unit,
      Math.round(current),
      Math.round(previous),
      previous === 0 ? null : (current - previous) / Math.abs(previous),
    ];

    return [
      {
        name: "Summary",
        notes,
        columns: [
          { header: "Metric", width: 22 },
          { header: "Unit", width: 9 },
          { header: "This period", width: 16, format: "int" },
          { header: "Previous period", width: 18, format: "int" },
          { header: "Change", width: 12, format: "percent" },
        ],
        rows: [
          line("Revenue", "USD", totals.revenue, prevTotals.revenue),
          line("COD collected", "USD", totals.cod, prevTotals.cod),
          line("Cost of goods", "USD", totals.cogs, prevTotals.cogs),
          line("Shipping cost", "USD", totals.shippingCost, prevTotals.shippingCost),
          line("Ad spend", "USD", totals.adSpend, prevTotals.adSpend),
          line("Net margin", "USD", netMargin, prevNet),
          line("Average order value", "USD", aov, prevAov),
          line("Orders", "orders", totals.orders, prevTotals.orders),
          line("Confirmed", "orders", totals.confirmed, prevTotals.confirmed),
          line("Shipped", "orders", totals.shipped, prevTotals.shipped),
          line("Delivered", "orders", totals.delivered, prevTotals.delivered),
          line("Returned", "orders", totals.returned, prevTotals.returned),
          line("Cancelled", "orders", totals.cancelled, prevTotals.cancelled),
        ],
      },
      {
        name: "Daily",
        notes,
        columns: [
          { header: "Date", width: 12, format: "date" },
          { header: "Orders", width: 11, format: "int" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "Shipped", width: 11, format: "int" },
          { header: "Delivered", width: 12, format: "int" },
          { header: "Returned", width: 11, format: "int" },
          { header: "Cancelled", width: 12, format: "int" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "COD collected", width: 15, format: "money" },
          { header: "Ad spend", width: 13, format: "money" },
        ],
        rows: rows.map((r) => [
          r.date,
          r.orders,
          r.confirmed,
          r.shipped,
          r.delivered,
          r.returned,
          r.cancelled,
          r.revenue,
          r.cod,
          r.adSpend,
        ]),
      },
      {
        name: "By market",
        notes,
        columns: [
          { header: "Market", width: 22 },
          { header: "Code", width: 8 },
          { header: "Orders", width: 11, format: "int" },
          { header: "Delivered", width: 12, format: "int" },
          { header: "Returned", width: 11, format: "int" },
          { header: "Delivery rate", width: 14, format: "percent" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "AOV", width: 11, format: "money" },
          { header: "Revenue share", width: 15, format: "percent" },
        ],
        rows: markets.map((m) => [
          m.name,
          m.code,
          m.totals.orders,
          m.totals.delivered,
          m.totals.returned,
          ratio(m.totals.delivered, m.totals.delivered + m.totals.returned),
          m.totals.revenue,
          ratio(m.totals.revenue, m.totals.delivered),
          ratio(m.totals.revenue, totals.revenue),
        ]),
      },
      {
        name: "Top products",
        notes,
        columns: [
          { header: "SKU", width: 12 },
          { header: "Product", width: 28 },
          { header: "Category", width: 16 },
          { header: "Market", width: 9 },
          { header: "Orders", width: 11, format: "int" },
          { header: "Delivered", width: 12, format: "int" },
          { header: "Returned", width: 11, format: "int" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "Margin", width: 11, format: "percent" },
        ],
        rows: products.map((p) => [
          p.sku,
          p.name,
          p.category,
          p.country,
          p.orders,
          p.delivered,
          p.returned,
          p.revenue,
          p.margin,
        ]),
      },
    ];
  }, [filters, range, rows, markets, products, totals, prevTotals, netMargin, prevNet, aov, prevAov]);

  const productColumns: Array<RankColumn<ProductRow>> = [
    {
      key: "name",
      label: "Product",
      render: (p) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-[var(--text)]">{p.name}</span>
          <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
            {p.sku} · {p.category}
          </span>
        </span>
      ),
    },
    {
      key: "market",
      label: "Top market",
      render: (p) => (
        <span className="flex items-center gap-1.5">
          <CountryFlag code={p.country} size={14} className="rounded-[2px]" />
          <span className="text-[var(--text-muted)]">{p.country}</span>
        </span>
      ),
    },
    {
      key: "orders",
      label: "Orders",
      align: "end",
      render: (p) => <span className="font-medium tabular-nums">{num(p.orders)}</span>,
      bar: (p) => p.orders,
    },
    {
      key: "delivery",
      label: "Delivered",
      align: "end",
      render: (p) => (
        <span className="tabular-nums text-[var(--text-muted)]">
          {num(p.delivered)}{" "}
          <span className="text-[11px]">({pct(ratio(p.delivered, p.orders))})</span>
        </span>
      ),
    },
    {
      key: "revenue",
      label: "Revenue",
      align: "end",
      render: (p) => <span className="font-bold tabular-nums text-[var(--text)]">{money(p.revenue)}</span>,
      bar: (p) => p.revenue,
    },
    {
      key: "margin",
      label: "Margin",
      align: "end",
      render: (p) => (
        <span
          className={
            p.margin >= 0.35
              ? "font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
              : p.margin >= 0.25
                ? "font-semibold tabular-nums text-amber-600 dark:text-amber-400"
                : "font-semibold tabular-nums text-red-600 dark:text-red-400"
          }
        >
          {pct(p.margin, 0)}
        </span>
      ),
    },
  ];

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Reports"
        description="Revenue, orders and fulfilment for the selected window and markets — the figures behind the monthly review."
        data={data}
        buildSheets={buildSheets}
        exportBase="Reports"
      />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Revenue"
          sub="delivered only"
          tone="brand"
          value={moneyCompact(totals.revenue)}
          delta={delta(totals.revenue, prevTotals.revenue)}
          trend={series.map((t) => t.revenue)}
          footnote={`${money(totals.cod)} collected in cash`}
        />
        <StatCard
          label="Orders"
          sub="created"
          tone="violet"
          value={compact(totals.orders)}
          delta={delta(totals.orders, prevTotals.orders)}
          trend={series.map((t) => t.orders)}
          footnote={`${pct(ratio(totals.confirmed, totals.orders))} confirmed by the call centre`}
        />
        <StatCard
          label="Delivered"
          sub="settled"
          tone="success"
          value={compact(totals.delivered)}
          delta={delta(totals.delivered, prevTotals.delivered)}
          trend={series.map((t) => t.delivered)}
          footnote={`${pct(deliveryRate)} of settled parcels arrived`}
        />
        <StatCard
          label="Average order value"
          sub="per delivery"
          tone="sky"
          value={money(aov, true)}
          delta={delta(aov, prevAov)}
          trend={series.map((t) => ratio(t.revenue, t.delivered))}
          footnote={`${num(totals.returned)} returns absorbed`}
        />
        <StatCard
          label="Net margin"
          sub="after COGS, shipping, ads"
          tone={netMargin >= 0 ? "amber" : "danger"}
          value={moneyCompact(netMargin)}
          delta={delta(netMargin, prevNet)}
          trend={series.map((t) => t.revenue - t.cogs - t.shippingCost - t.adSpend)}
          footnote={`${pct(ratio(netMargin, totals.revenue))} of revenue`}
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3">
        <ChartCard
          title="Revenue and order volume"
          description="Revenue on the left axis, orders on the right — they differ by three orders of magnitude and share an axis badly."
          actions={
            <Segmented
              value={metric}
              onChange={setMetric}
              ariaLabel="Primary metric"
              options={[
                { value: "revenue", label: "Revenue" },
                { value: "orders", label: "Orders" },
                { value: "delivered", label: "Delivered" },
              ]}
            />
          }
        >
          <LineChart
            height={300}
            labels={labels}
            formatY={TREND_META[metric].format}
            formatY2={compact}
            ariaLabel={`${TREND_META[metric].label} over ${range.label}`}
            series={[
              {
                key: "primary",
                label: `${TREND_META[metric].label} — ${range.label}`,
                values: series.map((t) => t[metric]),
                color: TREND_META[metric].color,
                area: true,
                format: TREND_META[metric].format,
              },
              ...(filters.compare
                ? [
                    {
                      key: "previous",
                      label: `Previous period — ${prevRange.label}`,
                      values: prevSeries.map((t) => t[metric]),
                      color: TREND_META[metric].color,
                      dashed: true,
                      format: TREND_META[metric].format,
                    },
                  ]
                : []),
              ...(metric === "revenue"
                ? [
                    {
                      key: "orders",
                      label: "Orders (right axis)",
                      values: series.map((t) => t.orders),
                      color: SERIES[2],
                      axis: "right" as const,
                      format: compact,
                    },
                  ]
                : []),
            ]}
          />
        </ChartCard>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1.35fr_1fr]">
          <ChartCard
            title="Fulfilment mix"
            description="Where every order in the window ended up. Stacked, because the total and the mix are both the point."
            footer="Recent buckets carry fewer settled parcels — a shipment sent yesterday is neither delivered nor returned yet."
          >
            <BarChart
              height={276}
              stacked
              labels={labels}
              formatY={compact}
              ariaLabel="Order outcomes per period"
              series={[
                {
                  key: "delivered",
                  label: "Delivered",
                  values: series.map((t) => t.delivered),
                  color: STATUS_COLOR.delivered,
                },
                {
                  key: "transit",
                  label: "In transit",
                  values: series.map((t) => Math.max(0, t.shipped - t.delivered - t.returned)),
                  color: STATUS_COLOR.shipped,
                },
                {
                  key: "returned",
                  label: "Returned",
                  values: series.map((t) => t.returned),
                  color: STATUS_COLOR.returned,
                },
                {
                  key: "cancelled",
                  label: "Cancelled",
                  values: series.map((t) => t.cancelled),
                  color: STATUS_COLOR.cancelled,
                },
              ]}
            />
          </ChartCard>

          <ChartCard
            title="Revenue by market"
            description="Share of the window's revenue, per country."
          >
            <DonutChart
              size={172}
              format={moneyCompact}
              centerValue={moneyCompact(totals.revenue)}
              centerLabel={filters.countries.length === 0 ? "All markets" : `${markets.length} markets`}
              ariaLabel="Revenue by market"
              data={markets.slice(0, 7).map((m) => ({ label: m.name, value: m.totals.revenue }))}
            />
          </ChartCard>
        </div>

        <ChartCard
          title="Market performance"
          description="Delivery rate is the number that moves margin most in COD — it is the cost of every parcel that comes back."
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
                key: "orders",
                label: "Orders",
                align: "end",
                render: (m) => <span className="tabular-nums">{num(m.totals.orders)}</span>,
                bar: (m) => m.totals.orders,
              },
              {
                key: "delivered",
                label: "Delivered",
                align: "end",
                render: (m) => <span className="tabular-nums">{num(m.totals.delivered)}</span>,
              },
              {
                key: "rate",
                label: "Delivery rate",
                align: "end",
                render: (m) => {
                  const r = ratio(m.totals.delivered, m.totals.delivered + m.totals.returned);
                  return (
                    <span
                      className={
                        r >= 0.8
                          ? "font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
                          : r >= 0.68
                            ? "font-semibold tabular-nums text-amber-600 dark:text-amber-400"
                            : "font-semibold tabular-nums text-red-600 dark:text-red-400"
                      }
                    >
                      {pct(r)}
                    </span>
                  );
                },
              },
              {
                key: "aov",
                label: "AOV",
                align: "end",
                render: (m) => (
                  <span className="tabular-nums text-[var(--text-muted)]">
                    {money(ratio(m.totals.revenue, m.totals.delivered), true)}
                  </span>
                ),
              },
              {
                key: "revenue",
                label: "Revenue",
                align: "end",
                render: (m) => (
                  <span className="font-bold tabular-nums text-[var(--text)]">{money(m.totals.revenue)}</span>
                ),
                bar: (m) => m.totals.revenue,
              },
            ]}
          />
        </ChartCard>

        <ChartCard
          title="Top products"
          description="The head of the catalogue for this window. Margin is coloured against the 25% / 35% bands."
          footer={`${products.length} products shown · exported in full on the "Top products" sheet.`}
        >
          <RankTable ranked rows={products} rowKey={(p) => p.sku} columns={productColumns} limit={6} />
        </ChartCard>
      </div>
    </div>
  );
}
