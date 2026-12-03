"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard, Segmented } from "@/components/analytics/ChartCard";
import { RankTable, type RankColumn } from "@/components/analytics/RankTable";
import { rateBandClass } from "@/components/analytics/RateCell";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import { BarChart, DonutChart, LineChart, SERIES, STATUS_COLOR } from "@/components/charts";
import { CountryFlag } from "@/lib/flag";
import { ImageZoom } from "@/components/ui/ImageZoom";
import { ProductTitleLink } from "@/components/product/ProductTitleLink";
import type { Sheet } from "@/lib/analytics/export";
import { fetchDialCodes } from "@/lib/api/geo";
import { fetchReport, type ReportPayload, type ReportProduct } from "@/lib/api/reports";
import { liftFraction, compact, delta, fmtMoney, num, pct } from "@/lib/analytics/format";
import { change, withLift } from "@/lib/analytics/sheetText";
import { LiftLine } from "@/components/analytics/LiftLine";

/**
 * REPORTS — the money view, wired to real order data.
 *
 * One request (`fetchReport`) returns everything on the page: four headline
 * figures with their previous-window deltas, the bucketed trend behind them,
 * the fulfilment mix (folded into the same buckets), and the market / product
 * breakdowns. Nothing here derives from a second call and nothing is simulated.
 *
 * Money is reported in the orders' own currency; when the selection spans more
 * than one it is converted to USD (`payload.displayCurrency` / `.converted`).
 */

type TrendMetric = "orders" | "delivered" | "revenue";

const MIX = [
  { key: "mixProcessing", label: "Processing", color: STATUS_COLOR.pending },
  { key: "mixInTransit", label: "In transit", color: STATUS_COLOR.shipped },
  { key: "mixDelivered", label: "Delivered", color: STATUS_COLOR.delivered },
  { key: "mixReturned", label: "Returned", color: STATUS_COLOR.returned },
  { key: "mixCancelled", label: "Cancelled", color: STATUS_COLOR.cancelled },
] as const;

export default function ReportsPage() {
  const data = useReportFilters();
  const { apiInput } = data;
  const [metric, setMetric] = React.useState<TrendMetric>("revenue");

  const [codeToId, setCodeToId] = React.useState<Map<string, number>>(new Map());
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => setCodeToId(new Map(list.map((d) => [d.code, d.countryId]))))
      .catch(() => undefined);
  }, []);

  const [payload, setPayload] = React.useState<ReportPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // The country filter travels as ISO codes (shared with the mock pages); the
  // API wants ids. Wait for the code→id map before firing so a filtered load
  // never silently drops its markets.
  const countryIds = React.useMemo(
    () =>
      apiInput.countryCodes
        .map((c) => codeToId.get(c))
        .filter((n): n is number => typeof n === "number"),
    [apiInput.countryCodes, codeToId],
  );
  const ready = apiInput.countryCodes.length === 0 || codeToId.size > 0;

  const queryKey = JSON.stringify({
    from: apiInput.from,
    to: apiInput.to,
    df: apiInput.dateField,
    cc: countryIds,
    m: apiInput.merchantId ?? null,
    ag: apiInput.agencyId ?? null,
    p: apiInput.productId ?? null,
    a: apiInput.agentId ?? null,

    t: apiInput.type ?? null,

    ts: apiInput.types ?? null,
  });

  React.useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetchReport({
      from: apiInput.from,
      to: apiInput.to,
      dateField: apiInput.dateField,
      countryIds: countryIds.length ? countryIds : undefined,
      merchantId: apiInput.merchantId,
      agencyId: apiInput.agencyId,
      productId: apiInput.productId,
      agentId: apiInput.agentId,

      type: apiInput.type,

      types: apiInput.types,
    })
      .then((p) => {
        if (alive) setPayload(p);
      })
      .catch((e: Error) => {
        if (alive) setError(e.message || "Could not load the report.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, ready]);

  const cur = payload?.displayCurrency ?? "USD";
  const curSym = payload?.displayCurrencySymbol ?? undefined;
  const m = (v: number | string, o?: { compact?: boolean; cents?: boolean }): string =>
    // exact: whole numbers stay whole, otherwise up to 2 decimals — so tables add up to the wallet.
    fmtMoney(v, cur, { exact: true, ...o, symbol: curSym });

  const trendLabels = React.useMemo(
    () => (payload?.trend ?? []).map((b) => b.label),
    [payload],
  );

  /**
   * Total / average for the tab currently on screen — shown beside the
   * coloured-square legend under the "Revenue and margin profit" chart. Each
   * tab has one headline series (orders / delivered / revenue); the extra
   * up-sell / cross-sell lines on the Orders tab are a rate, not a total, so
   * they are excluded from this summary on purpose.
   */
  const activeSeriesValues = React.useMemo(() => {
    const t = payload?.trend ?? [];
    if (metric === "orders") return t.map((b) => b.orders);
    if (metric === "delivered") return t.map((b) => b.delivered);
    return t.map((b) => Number(b.revenue));
  }, [payload, metric]);
  const activeTotal = activeSeriesValues.reduce((a, b) => a + b, 0);
  const activeAvg = activeSeriesValues.length > 0 ? activeTotal / activeSeriesValues.length : 0;
  const activeFormat = metric === "revenue" ? (n: number) => m(n, { compact: true }) : compact;
  const legendTrailing =
    activeSeriesValues.length > 0 ? (
      <>
        <span>
          Total <b className="font-semibold text-[var(--text)]">{activeFormat(activeTotal)}</b>
        </span>
        <span>
          Avg <b className="font-semibold text-[var(--text)]">{activeFormat(activeAvg)}</b>
        </span>
      </>
    ) : undefined;

  const buildSheets = React.useCallback((): Sheet[] => {
    if (!payload) return [];
    const notes = [
      `YallahSell — Analytics`,
      `Window: ${apiInput.from} to ${apiInput.to} · date type ${apiInput.dateField}`,
      `Markets: ${apiInput.countryCodes.length ? apiInput.countryCodes.join(", ") : "All"}`,
      `Currency: ${payload.displayCurrencySymbol} (${payload.displayCurrency})${payload.converted ? " (converted)" : ""}`,
      `Generated: ${new Date().toLocaleString("en-GB")}`,
    ];
    const s = payload.summary;
    const col = (header: string, width: number) => ({ header: header, width });
    const share = (n: number, orders: number): string => `${compact(n)} (${pct(orders > 0 ? n / orders : 0)})`;
    return [
      {
        name: "Overview",
        notes,
        columns: [col("Card", 18), col("Value", 16), col("Change", 11)],
        rows: [
          ["Revenue", m(s.revenue), change(Number(s.revenue), Number(s.revenuePrev))],
          ["Orders", compact(s.orders), change(s.orders, s.ordersPrev)],
          ["Delivered", compact(s.delivered), change(s.delivered, s.deliveredPrev)],
          ["Margin profit", m(s.marginProfit), change(Number(s.marginProfit), Number(s.marginProfitPrev))],
        ],
      },
      {
        name: "Order volume",
        notes,
        columns: [col("Period", 14), col("Total orders", 20), col("Up-sell", 18), col("Cross-sell", 18)],
        rows: payload.trend.map((b) => [
          b.label,
          `${compact(b.orders)} (${pct(s.orders > 0 ? b.orders / s.orders : 0)})`,
          share(b.upsellOrders, b.orders),
          share(b.crossSellOrders, b.orders),
        ]),
      },
      {
        name: "Confirmed and delivered",
        notes,
        columns: [col("Period", 14), col("Confirmed orders", 18), col("Delivered orders", 18)],
        rows: payload.trend.map((b) => [b.label, b.confirmed, b.delivered]),
      },
      {
        name: "Revenue and margin profit",
        notes,
        columns: [col("Period", 14), col("Revenue (delivered)", 22), col("Margin profit (delivered)", 26)],
        rows: payload.trend.map((b) => [b.label, m(b.revenue), m(b.marginProfit)]),
      },
      {
        name: "Fulfilment mix",
        notes,
        columns: [
          col("Period", 14), col("Processing", 12), col("In transit", 12), col("Delivered", 12),
          col("Returned", 12), col("Cancelled", 12),
        ],
        rows: payload.trend.map((b) => [
          b.label, b.mixProcessing, b.mixInTransit, b.mixDelivered, b.mixReturned, b.mixCancelled,
        ]),
      },
      {
        name: "Revenue by market",
        notes,
        columns: [col("Market", 24), col("Revenue", 18)],
        rows: payload.revenueByMarket
          .slice(0, 7)
          .map((r) => [r.name, m(payload.converted ? r.revenueBase : r.revenueLocal)]),
      },
      {
        name: "Market performance",
        notes,
        columns: [
          col("#", 5), col("Market", 24), col("Orders", 11), col("Delivered", 11), col("Deliv. rate", 13),
          col("RTO rate", 12), col("Margin", 16), col("Revenue", 34),
        ],
        rows: payload.marketPerformance.map((r, i) => [
          i + 1,
          r.name,
          num(r.orders),
          num(r.delivered),
          pct(r.deliveryRate),
          pct(r.rtoRate),
          m(r.marginProfit),
          withLift(m, r.revenue, r.revenueLift),
        ]),
      },
      {
        name: "Top products",
        notes,
        columns: [
          col("#", 5), col("Product", 34), col("Orders", 11), col("Delivered", 16), col("Revenue", 34), col("Margin", 16),
        ],
        rows: payload.topProducts.map((p, i) => [
          i + 1,
          p.name,
          num(p.orders),
          `${num(p.delivered)} (${pct(p.deliveryRate)})`,
          withLift(m, p.revenue, p.revenueLift),
          m(p.marginProfit),
        ]),
      },
    ];
  }, [payload, apiInput, m]);

  const productColumns: Array<RankColumn<ReportProduct>> = [
    {
      key: "name",
      label: "Product",
      render: (p) => (
        <span className="flex min-w-0 items-center gap-2.5">
          {p.thumbnail ? (
            <ImageZoom
              src={p.thumbnail}
              alt={p.name}
              width={32}
              height={32}
              wrapperClassName="shrink-0 rounded"
              className="h-8 w-8 rounded object-cover"
            />
          ) : (
            <span className="h-8 w-8 shrink-0 rounded bg-[var(--surface-2,rgba(128,128,128,0.15))]" />
          )}
          <span className="flex min-w-0 flex-col">
            <span className="min-w-0 truncate font-semibold text-[var(--text)]">
              <ProductTitleLink productId={p.productId} slug={p.slug} storefront={p.storefront}>
                {p.name}
              </ProductTitleLink>
            </span>
            <span className="truncate text-[10.5px] text-[var(--text-muted)]">{p.category ?? "—"}</span>
          </span>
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
      key: "delivered",
      label: "Delivered",
      align: "end",
      render: (p) => (
        <span className="tabular-nums text-[var(--text-muted)]">
          {num(p.delivered)}{" "}
          <span className={`text-[11px] font-semibold ${rateBandClass("delivery", p.deliveryRate)}`}>
            ({pct(p.deliveryRate)})
          </span>
        </span>
      ),
    },
    {
      key: "revenue",
      label: "Revenue",
      align: "end",
      render: (p) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-bold tabular-nums text-[var(--text)]">{m(p.revenue)}</span>
          <LiftLine lift={p.revenueLift} revenue={p.revenue} m={m} />
        </span>
      ),
      bar: (p) => Number(p.revenue),
    },
    {
      key: "margin",
      label: "Margin",
      align: "end",
      render: (p) => {
        const v = Number(p.marginProfit);
        return (
          <span
            className={
              v > 0
                ? "font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
                : "font-semibold tabular-nums text-red-600 dark:text-red-400"
            }
          >
            {m(v)}
          </span>
        );
      },
    },
  ];

  const s = payload?.summary;

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Analytics"
        compact
        data={data}
        buildSheets={buildSheets}
        exportBase="Analytics"
        printPdf
      />

      {error && (
        <div className="mb-4 rounded-[var(--radius-lg)] border border-danger/40 bg-danger/10 px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      )}

      <div className={loading ? "pointer-events-none opacity-60 transition-opacity" : "transition-opacity"}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Revenue"
            sub="delivered only"
            tone="brand"
            value={s ? m(s.revenue, { compact: true }) : "—"}
            delta={s ? delta(Number(s.revenue), Number(s.revenuePrev)) : null}
            trend={(payload?.trend ?? []).map((b) => Number(b.revenue))}
            trendLabels={trendLabels}
            format={(n) => m(n, { compact: true })}
          />
          <StatCard
            label="Orders"
            tone="violet"
            value={s ? compact(s.orders) : "—"}
            delta={s ? delta(s.orders, s.ordersPrev) : null}
            trend={(payload?.trend ?? []).map((b) => b.orders)}
            trendLabels={trendLabels}
            format={compact}
          />
          <StatCard
            label="Delivered"
            tone="success"
            value={s ? compact(s.delivered) : "—"}
            delta={s ? delta(s.delivered, s.deliveredPrev) : null}
            trend={(payload?.trend ?? []).map((b) => b.delivered)}
            trendLabels={trendLabels}
            format={compact}
          />
          <StatCard
            label="Margin profit"
            sub="after operation"
            tone={s && Number(s.marginProfit) >= 0 ? "amber" : "danger"}
            value={s ? m(s.marginProfit, { compact: true }) : "—"}
            delta={s ? delta(Number(s.marginProfit), Number(s.marginProfitPrev)) : null}
            trend={(payload?.trend ?? []).map((b) => Number(b.marginProfit))}
            trendLabels={trendLabels}
            format={(n) => m(n, { compact: true })}
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3">
          <ChartCard
            title={
              metric === "orders"
                ? "Order volume"
                : metric === "delivered"
                  ? "Confirmed and delivered"
                  : "Revenue and margin profit"
            }
            actions={
              <Segmented
                value={metric}
                onChange={setMetric}
                ariaLabel="Primary metric"
                options={[
                  { value: "orders", label: "Orders" },
                  { value: "delivered", label: "Delivered" },
                  { value: "revenue", label: "Revenue" },
                ]}
              />
            }
          >
            <LineChart
              height={300}
              labels={trendLabels}
              formatY={metric === "revenue" ? (n) => m(n, { compact: true }) : compact}
              legendTrailing={legendTrailing}
              ariaLabel={`${metric} over the window`}
              series={
                metric === "orders"
                  ? [
                      {
                        key: "orders",
                        label: "Total orders",
                        values: (payload?.trend ?? []).map((b) => b.orders),
                        color: SERIES[3],
                        area: true,
                        // Value + its share of every order in the selected period.
                        format: (n) => `${compact(n)} (${pct(s && s.orders > 0 ? n / s.orders : 0)})`,
                      },
                      {
                        key: "upsell",
                        label: "Up-sell",
                        // Counts on the SAME axis as total orders, so the line can
                        // never rise above it. The rate lives in the tooltip.
                        values: (payload?.trend ?? []).map((b) => b.upsellOrders),
                        color: SERIES[1],
                        format: (n, i) => {
                          const day = payload?.trend[i]?.orders ?? 0;
                          return `${compact(n)} (${pct(day > 0 ? n / day : 0)})`;
                        },
                      },
                      {
                        key: "crossSell",
                        label: "Cross-sell",
                        values: (payload?.trend ?? []).map((b) => b.crossSellOrders),
                        color: SERIES[2],
                        format: (n, i) => {
                          const day = payload?.trend[i]?.orders ?? 0;
                          return `${compact(n)} (${pct(day > 0 ? n / day : 0)})`;
                        },
                      },
                    ]
                  : metric === "delivered"
                    ? [
                        {
                          key: "confirmed",
                          label: "Confirmed orders",
                          values: (payload?.trend ?? []).map((b) => b.confirmed),
                          color: STATUS_COLOR.confirmed,
                          area: true,
                          format: compact,
                        },
                        {
                          key: "delivered",
                          label: "Delivered orders",
                          values: (payload?.trend ?? []).map((b) => b.delivered),
                          color: STATUS_COLOR.delivered,
                          format: compact,
                        },
                      ]
                    : [
                        {
                          key: "revenue",
                          label: "Revenue (delivered)",
                          values: (payload?.trend ?? []).map((b) => Number(b.revenue)),
                          color: SERIES[0],
                          area: true,
                          format: (n) => m(n, { compact: true }),
                        },
                        {
                          key: "margin",
                          label: "Margin profit (delivered)",
                          values: (payload?.trend ?? []).map((b) => Number(b.marginProfit)),
                          color: STATUS_COLOR.delivered,
                          format: (n) => m(n, { compact: true }),
                        },
                      ]
              }
            />
          </ChartCard>

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1.35fr_1fr]">
            <ChartCard
              title="Fulfilment mix"
              description="Where every order in the window ended up. Processing = processing / no-answer; In transit = confirmed / WFD / DIP."
            >
              <BarChart
                height={276}
                stacked
                labels={trendLabels}
                formatY={compact}
                ariaLabel="Order outcomes per period"
                series={MIX.map((g) => ({
                  key: g.key,
                  label: g.label,
                  values: (payload?.trend ?? []).map((b) => b[g.key]),
                  color: g.color,
                }))}
              />
            </ChartCard>

            <ChartCard title="Revenue by market" description="Delivered-order revenue, per country.">
              <DonutChart
                size={172}
                format={(n) => m(n)}
                centerValue={s ? m(s.revenue, { compact: true }) : "—"}
                centerLabel={
                  payload && payload.revenueByMarket.length > 0
                    ? `${payload.revenueByMarket.length} markets`
                    : "No markets"
                }
                ariaLabel="Revenue by market"
                data={(payload?.revenueByMarket ?? []).slice(0, 7).map((r) => ({
                  label: r.name,
                  value: payload?.converted ? Number(r.revenueBase) : Number(r.revenueLocal),
                }))}
              />
            </ChartCard>
          </div>

          <ChartCard
            title="Market performance"
            description="Delivery and RTO rates are over orders that are not pending — the same denominator as Insights. Ordered by revenue."
          >
            <RankTable
              ranked
              rows={payload?.marketPerformance ?? []}
              rowKey={(r) => String(r.countryId)}
              limit={8}
              columns={[
                {
                  key: "market",
                  label: "Market",
                  render: (r) => (
                    <span className="flex items-center gap-2">
                      <CountryFlag code={r.code} size={16} className="rounded-[2px]" />
                      <span className="font-semibold text-[var(--text)]">{r.name}</span>
                    </span>
                  ),
                },
                {
                  key: "orders",
                  label: "Orders",
                  align: "end",
                  render: (r) => <span className="tabular-nums">{num(r.orders)}</span>,
                  bar: (r) => r.orders,
                },
                {
                  key: "delivered",
                  label: "Delivered",
                  align: "end",
                  render: (r) => <span className="tabular-nums">{num(r.delivered)}</span>,
                },
                {
                  key: "rate",
                  label: "Deliv. rate",
                  align: "end",
                  render: (r) => (
                    <span
                      className={`font-semibold tabular-nums ${rateBandClass("delivery", r.deliveryRate)}`}
                    >
                      {pct(r.deliveryRate)}
                    </span>
                  ),
                },
                {
                  key: "rto",
                  label: "RTO rate",
                  align: "end",
                  render: (r) => (
                    <span className={`font-semibold tabular-nums ${rateBandClass("rto", r.rtoRate)}`}>
                      {pct(r.rtoRate)}
                    </span>
                  ),
                },
                {
                  key: "margin",
                  label: "Margin",
                  align: "end",
                  render: (r) => (
                    <span className="tabular-nums text-[var(--text-muted)]">{m(r.marginProfit)}</span>
                  ),
                },
                {
                  key: "revenue",
                  label: "Revenue",
                  align: "end",
                  render: (r) => (
                    <span className="flex flex-col items-end leading-tight">
                      <span className="font-bold tabular-nums text-[var(--text)]">{m(r.revenue)}</span>
                      <LiftLine lift={r.revenueLift} revenue={r.revenue} m={m} />
                    </span>
                  ),
                  bar: (r) => Number(r.revenue),
                },
              ]}
            />
          </ChartCard>

          <ChartCard
            title="Top products"
            description="Ordered by number of orders containing the product. Revenue is the delivered-order revenue those orders carried."
            footer={
              payload
                ? `${payload.topProducts.length} products · exported in full on the "Top products" sheet.`
                : undefined
            }
          >
            <RankTable
              ranked
              rows={payload?.topProducts ?? []}
              rowKey={(p) => p.productId}
              columns={productColumns}
              limit={8}
            />
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
