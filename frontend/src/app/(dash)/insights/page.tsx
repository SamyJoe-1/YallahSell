"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard } from "@/components/analytics/ChartCard";
import { RankTable } from "@/components/analytics/RankTable";
import { merchantColumns } from "@/components/analytics/merchantColumns";
import { StatusBreakdown } from "@/components/analytics/StatusBreakdown";
import { BAND, RateCell, gaugeThresholds } from "@/components/analytics/RateCell";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { Avatar } from "@/components/profile/Avatar";
import { BarChart, HeatMap, LineChart, RadialGauge, STATUS_COLOR } from "@/components/charts";
import type { Sheet } from "@/lib/analytics/export";
import { fetchDialCodes } from "@/lib/api/geo";
import {
  fetchInsights,
  pollInsightsExportJob,
  startInsightsExport,
  type InsightsAgent,
  type InsightsMerchant,
  type InsightsPayload,
  type InsightsTrendBucket,
} from "@/lib/api/insights";
import { liftFraction, compact, delta, fmtMoney, num, pct } from "@/lib/analytics/format";
import { LiftLine } from "@/components/analytics/LiftLine";
import { LeadsCell, LiftItemsCell } from "@/components/analytics/leadCells";

/**
 * INSIGHTS & PERFORMANCE — the operational view, wired to real order data.
 *
 * Reports answers "how much did we make". This answers "where is it leaking":
 * which pile the orders are sitting in, which agent closes calls, how the
 * fulfilment outcomes move, and when the phones ring. Every panel is about a
 * RATE or a BACKLOG, not a total, because that is what an operator can act on.
 *
 * One request (`fetchInsights`) returns everything on the page — same filter
 * bar, same window resolution and same export control as `/reports`, because
 * they are two views of one aggregate and a second filter implementation is a
 * second set of numbers that disagree.
 *
 * MONEY is reported in the orders' own currency; when the selection spans more
 * than one it is converted to USD (`payload.displayCurrency` / `.converted`).
 */

const HOURS = Array.from({ length: 24 }, (_, h) => `${h}`.padStart(2, "0"));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function InsightsPage() {
  const data = useReportFilters();
  const { apiInput } = data;
  // A merchant (`reports.viewOwn`) reads his own numbers only — the "Merchant"
  // and "Agent" filters are already hidden for him by `ReportFilterBar`
  // (shared with `/reports`). Here it additionally hides the staff-only
  // call-center leaderboard and swaps card 1 for his own product count.
  const user = useDashboardUser();
  const isMerchant = user?.roleKey === "merchant";

  // The country filter travels as ISO codes (shared with the sibling pages);
  // the API wants ids. Wait for the map before firing so a filtered load never
  // silently drops its markets. Same handshake as `/reports`.
  const [codeToId, setCodeToId] = React.useState<Map<string, number>>(new Map());
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => setCodeToId(new Map(list.map((d) => [d.code, d.countryId]))))
      .catch(() => undefined);
  }, []);

  const [payload, setPayload] = React.useState<InsightsPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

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
    p: apiInput.productId ?? null,
    a: apiInput.agentId ?? null,
  });

  React.useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetchInsights({
      from: apiInput.from,
      to: apiInput.to,
      dateField: apiInput.dateField,
      countryIds: countryIds.length ? countryIds : undefined,
      merchantId: apiInput.merchantId,
      productId: apiInput.productId,
      agentId: apiInput.agentId,
    })
      .then((p) => {
        if (alive) setPayload(p);
      })
      .catch((e: Error) => {
        if (alive) setError(e.message || "Could not load the insights.");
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
  const m = (v: number | string, o?: { compact?: boolean }): string =>
    fmtMoney(v, cur, { ...o, symbol: curSym });

  const s = payload?.summary;
  const trend: InsightsTrendBucket[] = React.useMemo(
    () => payload?.trend ?? [],
    [payload],
  );
  const labels = React.useMemo(() => trend.map((b) => b.label), [trend]);

  /**
   * The scorecard reads NEWEST FIRST while the chart beside it reads oldest to
   * newest, and that is deliberate. A chart is a shape you read left to right;
   * a table is a lookup, and the row anyone opens this page for is the most
   * recent one. Left ascending, the first eight rows of a 30-day window are the
   * eight days furthest from today — which on a young account is eight rows of
   * zeros and nothing else.
   */
  const recentFirst = React.useMemo(() => [...trend].reverse(), [trend]);

  /**
   * The sparse call grid expanded to the full 7 x 24 the heat map draws — ONE
   * grid, coloured by total contacts per cell, with the per-state breakdown
   * (Answered / No answer / Contacted) kept alongside for the hover card.
   */
  const heatCombined = React.useMemo(() => {
    const grid: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 0),
    );
    const detail: Array<Array<{ answered: number; noAnswer: number; sent: number }>> =
      Array.from({ length: 7 }, () =>
        Array.from({ length: 24 }, () => ({ answered: 0, noAnswer: 0, sent: 0 })),
      );
    for (const c of payload?.callLoad ?? []) {
      if (c.weekday < 0 || c.weekday > 6 || c.hour < 0 || c.hour > 23) continue;
      grid[c.weekday][c.hour] = c.answered + c.noAnswer + c.sent;
      detail[c.weekday][c.hour] = { answered: c.answered, noAnswer: c.noAnswer, sent: c.sent };
    }
    return { grid, detail };
  }, [payload]);


  const buildSheets = React.useCallback((): Sheet[] => {
    if (!payload) return [];
    const notes = [
      `YallahSell — Insights & performance`,
      `Window: ${apiInput.from} to ${apiInput.to} · date type ${apiInput.dateField}`,
      `Markets: ${apiInput.countryCodes.length ? apiInput.countryCodes.join(", ") : "All"}`,
      `Currency: ${payload.displayCurrencySymbol} (${payload.displayCurrency})${payload.converted ? " (converted)" : ""}`,
      `Rates are taken over orders that are NOT pending. Call times are UTC.`,
      `Generated: ${new Date().toLocaleString("en-GB")}`,
    ];
    const sm = payload.summary;
    return [
      {
        name: "Summary",
        notes,
        columns: [
          { header: "Metric", width: 26 },
          { header: "Value", width: 16 },
          { header: "Basis", width: 44 },
        ],
        rows: [
          ["Marketplace products", sm.marketplaceProducts, `of ${sm.productsTotal} products on file`],
          // Rates go in PRE-FORMATTED on this sheet. Its "Value" column holds
          // counts and rates side by side, so it carries no cell format — and a
          // raw 0.0666 in a column of whole numbers is read as six-hundredths of
          // an order, not as 6.7%. The typed columns on the other sheets keep
          // their fractions, where the percent format does the scaling.
          ["Delivery rate", pct(sm.deliveryRate), `${sm.delivered} delivered of ${sm.deliveryDenom} shipped`],
          ["Return rate", pct(sm.returnRate), `${sm.returned} returned of ${sm.deliveryDenom} shipped`],
          ["Contacts logged", sm.calls, `phone ${sm.callsPhone} · WhatsApp ${sm.callsWhatsapp} · email ${sm.callsEmail}`],
          ["Confirmation rate", pct(sm.confirmationRate), `reached confirmation ÷ ${sm.confirmDenom} eligible`],
          ["Answer rate", pct(sm.answerRate), `${sm.answered} answered / ${sm.noAnswer} no answer (sent excluded)`],
          ["Pending orders (untouched)", sm.pending, "still pending — nobody has started"],
        ],
      },
      {
        name: "Status breakdown",
        notes,
        columns: [
          { header: "Group", width: 18 },
          { header: "Statuses", width: 26 },
          { header: "Orders", width: 11, format: "int" },
          { header: "Share", width: 11, format: "percent" },
        ],
        // Sub-rows follow their group; their share is of the GROUP total.
        rows: payload.statusGroups.flatMap((g) => [
          [g.label, g.statuses.join(", "), g.count, g.share],
          ...g.children.map((c) => [
            `   • ${c.label} (of ${g.label})`,
            c.statuses.join(", "),
            c.count,
            c.share,
          ]),
        ]),
      },
      {
        name: "Outcomes over time",
        notes,
        columns: [
          { header: "Bucket", width: 14 },
          { header: "Orders", width: 11, format: "int" },
          { header: "Non-pending", width: 13, format: "int" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "In transit", width: 12, format: "int" },
          { header: "Delivered", width: 12, format: "int" },
          { header: "Returned", width: 11, format: "int" },
          { header: "Delivery rate", width: 14, format: "percent" },
          { header: "Return rate", width: 13, format: "percent" },
        ],
        rows: payload.trend.map((b) => [
          b.label,
          b.orders,
          b.handled,
          b.confirmed,
          b.inTransit,
          b.delivered,
          b.returned,
          b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0,
          b.deliveryDenom > 0 ? b.returned / b.deliveryDenom : 0,
        ]),
      },
      {
        name: "Agents",
        notes,
        columns: [
          { header: "Agent", width: 24 },
          { header: "Username", width: 18 },
          { header: "Leads", width: 10, format: "int" },
          { header: "Hold", width: 10, format: "int" },
          { header: "Delayed", width: 10, format: "int" },
          { header: "Lift orders", width: 12, format: "int" },
          { header: "Up pcs", width: 10, format: "int" },
          { header: "Cross pcs", width: 11, format: "int" },
          { header: "Answered", width: 12, format: "int" },
          { header: "Calls", width: 11, format: "int" },
          { header: "Answer rate", width: 13, format: "percent" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "Confirm rate", width: 14, format: "percent" },
          { header: "Delivered", width: 12, format: "int" },
          { header: "Delivery rate", width: 14, format: "percent" },
          { header: `Expected Revenue (${payload.displayCurrency})`, width: 20, format: "money" },
          { header: "Exp. lift", width: 12, format: "money" },
          { header: "Exp. lift %", width: 12, format: "percent" },
          { header: `Sales (${payload.displayCurrency})`, width: 16, format: "money" },
        ],
        rows: payload.agents.map((a) => [
          a.name,
          a.username,
          a.orders,
          a.hold,
          a.delayed,
          a.liftOrders,
          a.upPcs,
          a.crossPcs,
          a.answered,
          a.calls,
          a.answerRate,
          a.confirmed,
          a.confirmRate,
          a.delivered,
          a.deliveryRate,
          Number(a.expectedRevenue),
          Number(a.expectedLift),
          liftFraction(a.expectedLift, a.expectedRevenue) ?? 0,
          Number(a.sales),
        ]),
      },
      {
        name: "Merchants",
        notes,
        columns: [
          { header: "Merchant", width: 24 },
          { header: "ID", width: 10 },
          { header: "Leads", width: 10, format: "int" },
          { header: "Hold", width: 10, format: "int" },
          { header: "Delayed", width: 10, format: "int" },
          { header: "Lift orders", width: 12, format: "int" },
          { header: "Up pcs", width: 10, format: "int" },
          { header: "Cross pcs", width: 11, format: "int" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "Confirm rate", width: 13, format: "percent" },
          { header: "Cancelled", width: 11, format: "int" },
          { header: "Cancel rate", width: 12, format: "percent" },
          { header: "Delivered", width: 11, format: "int" },
          { header: "Shipped", width: 10, format: "int" },
          { header: "Delivery rate", width: 13, format: "percent" },
          { header: "Returned", width: 10, format: "int" },
          { header: "Return rate", width: 12, format: "percent" },
          { header: `Expected Revenue (${payload.displayCurrency})`, width: 20, format: "money" },
          { header: "Exp. lift", width: 12, format: "money" },
          { header: "Exp. lift %", width: 12, format: "percent" },
          { header: `Sales (${payload.displayCurrency})`, width: 16, format: "money" },
        ],
        rows: payload.merchants.map((x) => [
          x.name,
          `#${x.merchantId}`,
          x.leads,
          x.hold,
          x.delayed,
          x.liftOrders,
          x.upPcs,
          x.crossPcs,
          x.confirmed,
          x.confirmRate,
          x.cancelled,
          x.cancelRate,
          x.delivered,
          x.deliveryDenom,
          x.deliveryRate,
          x.returned,
          x.returnRate,
          Number(x.expectedRevenue),
          Number(x.expectedLift),
          liftFraction(x.expectedLift, x.expectedRevenue) ?? 0,
          Number(x.sales),
        ]),
      },
      {
        name: "Call load",
        notes,
        columns: [
          { header: "Weekday (UTC)", width: 14 },
          ...HOURS.map((h) => ({ header: `${h}:00`, width: 8, format: "int" as const })),
        ],
        rows: WEEKDAYS.map((day, wd) => [
          day,
          ...Array.from({ length: 24 }, (_, hr) => {
            const cell = payload.callLoad.find(
              (c) => c.weekday === wd && c.hour === hr,
            );
            return cell ? cell.calls : 0;
          }),
        ]),
      },
    ];
  }, [payload, apiInput]);

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Insights & performance"
        compact
        data={data}
        buildSheets={buildSheets}
        exportBase="Insights"
        server={{ start: startInsightsExport, poll: pollInsightsExportJob }}
      />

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
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {isMerchant ? (
            <StatCard
              label="Products"
              sub="your product list"
              tone="brand"
              hasDelta={false}
              value={s ? compact(s.myProductsCount ?? 0) : "—"}
              trend={trend.map(() => s?.myProductsCount ?? 0)}
              trendLabels={labels}
              format={compact}
            />
          ) : (
            <StatCard
              label="Marketplace"
              sub="dropshipping products"
              tone="brand"
              hasDelta={false}
              value={s ? compact(s.marketplaceProducts) : "—"}
              trend={trend.map(() => s?.marketplaceProducts ?? 0)}
              trendLabels={labels}
              format={compact}
            />
          )}
          <StatCard
            label="Delivery rate"
            sub="in transit"
            tone="success"
            value={s ? pct(s.deliveryRate) : "—"}
            delta={s ? delta(s.deliveryRate, s.deliveryRatePrev) : null}
            trend={trend.map((b) => (b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0))}
            trendLabels={labels}
            format={(n) => pct(n)}
          />
          <StatCard
            label="Return rate"
            sub="in transit"
            tone="danger"
            invertDelta
            value={s ? pct(s.returnRate) : "—"}
            delta={s ? delta(s.returnRate, s.returnRatePrev) : null}
            trend={trend.map((b) => (b.deliveryDenom > 0 ? b.returned / b.deliveryDenom : 0))}
            trendLabels={labels}
            format={(n) => pct(n)}
          />
          <StatCard
            label="Calls"
            sub="phone, WhatsApp, email"
            tone="violet"
            value={s ? compact(s.calls) : "—"}
            delta={s ? delta(s.calls, s.callsPrev) : null}
            trend={trend.map((b) => b.calls)}
            trendLabels={labels}
            format={compact}
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-[1fr_1.15fr]">
          <ChartCard
            title="Order status breakdown"
          >
            <StatusBreakdown
              groups={payload?.statusGroups ?? []}
              loading={loading}
            />
          </ChartCard>

          <div className="grid grid-cols-1 gap-3">
            <ChartCard
              title="Operational health"
            >
              <div className="grid grid-cols-2 gap-3 py-1 sm:grid-cols-4">
                <RadialGauge
                  value={s?.confirmationRate ?? 0}
                  label="Confirmation"
                  caption="higher is better"
                  {...gaugeThresholds("confirmation")}
                />
                <RadialGauge
                  value={s?.deliveryRate ?? 0}
                  label="Delivery"
                  caption="higher is better"
                  {...gaugeThresholds("delivery")}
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
                  {...gaugeThresholds("rto")}
                />
              </div>
            </ChartCard>

            <ChartCard
              title="Order outcomes over time"
            >
              <LineChart
                height={188}
                labels={labels}
                formatY={compact}
                ariaLabel="Confirmed, delivered and returned orders over time"
                series={[
                  {
                    key: "confirm",
                    label: "Confirmed",
                    values: trend.map((b) => b.confirmed),
                    color: STATUS_COLOR.confirmed,
                    area: true,
                    format: (n) => compact(n),
                  },
                  {
                    key: "delivery",
                    label: "Delivered",
                    values: trend.map((b) => b.delivered),
                    color: STATUS_COLOR.delivered,
                    format: (n) => compact(n),
                  },
                  {
                    key: "returned",
                    label: "Returned",
                    values: trend.map((b) => b.returned),
                    color: STATUS_COLOR.returned,
                    format: (n) => compact(n),
                  },
                ]}
              />
            </ChartCard>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3">
          {/* Staff only — a merchant has no agents to rank. */}
          {!isMerchant && (
          <ChartCard
            title="Call-center leaderboard"
          >
            <RankTable
              ranked
              rows={payload?.agents ?? []}
              rowKey={(a: InsightsAgent) => a.agentId}
              limit={5}
              moreLabel="Show more"
              columns={[
                {
                  key: "agent",
                  label: "Agent",
                  render: (a: InsightsAgent) => (
                    <span className="flex min-w-0 items-center gap-2">
                      <Avatar
                        src={a.avatar}
                        username={a.username}
                        firstName={a.name.split(" ")[0]}
                        lastName={a.name.split(" ").slice(1).join(" ")}
                        size={28}
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-semibold text-[var(--text)]">
                          {a.name}
                        </span>
                        <span className="truncate text-[10.5px] text-[var(--text-muted)]">
                          @{a.username}
                        </span>
                      </span>
                    </span>
                  ),
                },
                {
                  key: "leads",
                  label: "Leads",
                  align: "end",
                  render: (a: InsightsAgent) => <LeadsCell leads={a.orders} hold={a.hold} delayed={a.delayed} />,
                  bar: (a: InsightsAgent) => a.orders,
                },
                {
                  key: "lift",
                  label: "Lift",
                  align: "end",
                  render: (a: InsightsAgent) => (
                    <LiftItemsCell liftOrders={a.liftOrders} leads={a.orders} up={a.upPcs} cross={a.crossPcs} />
                  ),
                },
                {
                  key: "calls",
                  label: "Calls",
                  align: "end",
                  render: (a: InsightsAgent) => (
                    <span className="flex flex-col items-end leading-tight">
                      <span className="tabular-nums text-[var(--text-muted)]">
                        {num(a.answered)}
                        <span className="text-[11px]"> / {num(a.calls)}</span>
                      </span>
                      <RateCell
                        value={a.answerRate}
                        denom={a.calls}
                        className="text-[11px] font-semibold"
                      />
                    </span>
                  ),
                  bar: (a: InsightsAgent) => a.calls,
                },
                {
                  key: "confirmed",
                  label: "Confirmed",
                  align: "end",
                  render: (a: InsightsAgent) => (
                    <span className="flex flex-col items-end leading-tight">
                      <span className="font-medium tabular-nums">
                        {num(a.confirmed)}
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {" "}
                          / {num(a.confirmDenom)}
                        </span>
                      </span>
                      <RateCell
                        value={a.confirmRate}
                        denom={a.confirmDenom}
                        kind="confirmation"
                        className="text-[11px] font-semibold"
                      />
                    </span>
                  ),
                  bar: (a: InsightsAgent) => a.confirmed,
                },
                {
                  key: "delivery",
                  label: "Delivery",
                  align: "end",
                  render: (a: InsightsAgent) => (
                    <span className="flex flex-col items-end leading-tight">
                      <span className="font-medium tabular-nums">
                        {num(a.delivered)}
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {" "}
                          / {num(a.deliveryDenom)}
                        </span>
                      </span>
                      <RateCell
                        value={a.deliveryRate}
                        denom={a.deliveryDenom}
                        kind="delivery"
                        className="text-[11px] font-semibold"
                      />
                    </span>
                  ),
                },
                {
                  key: "expected",
                  label: "Expected Revenue",
                  align: "end",
                  render: (a: InsightsAgent) => (
                    <span className="flex flex-col items-end leading-tight">
                      <span className="font-semibold tabular-nums text-[var(--text-muted)]">
                        {m(a.expectedRevenue)}
                      </span>
                      <LiftLine lift={a.expectedLift} revenue={a.expectedRevenue} m={m} />
                    </span>
                  ),
                  bar: (a: InsightsAgent) => Number(a.expectedRevenue),
                },
                {
                  key: "sales",
                  label: "Sales",
                  align: "end",
                  render: (a: InsightsAgent) => (
                    <span className="flex flex-col items-end leading-tight">
                      <span className="font-bold tabular-nums text-[var(--text)]">
                        {m(a.sales)}
                      </span>
                    </span>
                  ),
                  bar: (a: InsightsAgent) => Number(a.sales),
                },
              ]}
            />
          </ChartCard>
          )}

          {/* Staff only — same component as the agents board, per merchant. */}
          {!isMerchant && (
          <ChartCard title="Merchants leaderboard">
            <RankTable
              ranked
              rows={payload?.merchants ?? []}
              rowKey={(x: InsightsMerchant) => x.merchantId}
              limit={5}
              moreLabel="Show more"
              columns={merchantColumns(m, { showMerchant: true })}
            />
          </ChartCard>
          )}

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <ChartCard
              title="Fulfilment outcomes"
            >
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
              title="Fulfilment scorecard"
            >
              <RankTable
                rows={recentFirst}
                rowKey={(b: InsightsTrendBucket) => b.key}
                limit={8}
                columns={[
                  {
                    key: "period",
                    label: "Period",
                    render: (b: InsightsTrendBucket) => (
                      <span className="font-semibold text-[var(--text)]">{b.label}</span>
                    ),
                  },
                  {
                    key: "delivered",
                    label: "Delivered",
                    align: "end",
                    render: (b: InsightsTrendBucket) => (
                      <span className="tabular-nums">{num(b.delivered)}</span>
                    ),
                  },
                  {
                    key: "transit",
                    label: "In transit",
                    align: "end",
                    render: (b: InsightsTrendBucket) => (
                      <span className="tabular-nums text-[var(--text-muted)]">
                        {num(b.inTransit)}
                      </span>
                    ),
                  },
                  {
                    key: "returned",
                    label: "Returned",
                    align: "end",
                    render: (b: InsightsTrendBucket) => (
                      <span className="tabular-nums text-[var(--text-muted)]">
                        {num(b.returned)}
                      </span>
                    ),
                  },
                  {
                    key: "rate",
                    label: "Deliv. rate",
                    align: "end",
                    render: (b: InsightsTrendBucket) => (
                      <RateCell
                        value={b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0}
                        denom={b.deliveryDenom}
                        kind="delivery"
                        className="font-semibold"
                      />
                    ),
                    bar: (b: InsightsTrendBucket) =>
                      b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0,
                  },
                  {
                    key: "rto",
                    label: "Return rate",
                    align: "end",
                    render: (b: InsightsTrendBucket) => (
                      <RateCell
                        value={b.deliveryDenom > 0 ? b.returned / b.deliveryDenom : 0}
                        denom={b.deliveryDenom}
                        kind="rto"
                        invert
                      />
                    ),
                  },
                ]}
              />
            </ChartCard>
          </div>

          <ChartCard
            title="Call activity by hour"
            description="When contacts land, by weekday and hour (UTC)."
          >
            {heatCombined.grid.flat().every((v) => v === 0) ? (
              <p className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
                No contacts logged in this window.
              </p>
            ) : (
              <HeatMap
                values={heatCombined.grid}
                rowLabels={WEEKDAYS}
                colLabels={HOURS}
                colLabelStep={2}
                format={(n) => `${num(n)} contacts`}
                cellLabel={(r, c) => {
                  const d = heatCombined.detail[r][c];
                  const parts = [
                    d.answered >= 1 ? `${d.answered} answered` : null,
                    d.noAnswer >= 1 ? `${d.noAnswer} no answer` : null,
                    d.sent >= 1 ? `${d.sent} contacted` : null,
                  ].filter((p): p is string => p !== null);
                  return parts.length > 0 ? parts.join(" · ") : "0 contacts";
                }}
                ariaLabel="Contacts by hour and weekday, UTC"
              />
            )}
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
