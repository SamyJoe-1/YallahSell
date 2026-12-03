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
  type InsightsAgent,
  type InsightsMerchant,
  type InsightsPayload,
  type InsightsTrendBucket,
} from "@/lib/api/insights";
import { liftFraction, compact, delta, fmtMoney, num, pct, signed } from "@/lib/analytics/format";
import { change, leadsText, liftItemsText, ratio, rateOnly, withLift } from "@/lib/analytics/sheetText";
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
  // An agency sees no call-center agents (no Agent Performance for it).
  const me_isStaffKind = user?.roleKey !== "agency";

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
    fetchInsights({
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
      `Generated: ${new Date().toLocaleString("en-GB")}`,
    ];
    const sm = payload.summary;
    const text = (header: string, width: number) => ({ header, width });
    const sheets: Sheet[] = [
      {
        name: "Overview",
        notes,
        columns: [text("Card", 22), text("Value", 16), text("Change", 11)],
        rows: [
          isMerchant
            ? ["Products", compact(sm.myProductsCount ?? 0), ""]
            : ["Marketplace", compact(sm.marketplaceProducts), ""],
          ["Delivery rate", pct(sm.deliveryRate), change(sm.deliveryRate, sm.deliveryRatePrev)],
          ["Return rate", pct(sm.returnRate), change(sm.returnRate, sm.returnRatePrev)],
          ["Calls", compact(sm.calls), change(sm.calls, sm.callsPrev)],
        ],
      },
      {
        name: "Order status breakdown",
        notes,
        columns: [text("Status", 28), text("Orders", 11), text("Share", 11)],
        rows: payload.statusGroups.flatMap((g) => [
          [g.label, num(g.count), pct(g.share)],
          ...g.children.map((c) => [`   ${c.label}`, num(c.count), pct(c.share)]),
        ]),
      },
      {
        name: "Operational health",
        notes,
        columns: [text("Gauge", 18), text("Value", 12)],
        rows: [
          ["Confirmation", pct(sm.confirmationRate)],
          ["Delivery", pct(sm.deliveryRate)],
          ["Answer rate", pct(sm.answerRate)],
          ["Returns", pct(sm.returnRate)],
        ],
      },
      {
        name: "Order outcomes over time",
        notes,
        columns: [text("Period", 14), text("Confirmed", 12), text("Delivered", 12), text("Returned", 12)],
        rows: payload.trend.map((b) => [b.label, b.confirmed, b.delivered, b.returned]),
      },
    ];
    if (!isMerchant) {
      sheets.push(
        {
          name: "Call-center leaderboard",
          notes,
          columns: [
            text("#", 5), text("Agent", 28), text("Leads", 26), text("Lift", 30), text("Calls", 16),
            text("Confirmed", 16), text("Delivery", 16), text("Expected Revenue", 34), text("Sales", 16),
          ],
          rows: payload.agents.map((a, i) => [
            i + 1,
            `${a.name} (@${a.username})`,
            leadsText(a.orders, a.hold, a.delayed),
            liftItemsText(a.liftOrders, a.orders, a.upPcs, a.crossPcs),
            ratio(a.answered, a.calls, a.answerRate),
            ratio(a.confirmed, a.confirmDenom, a.confirmRate),
            ratio(a.delivered, a.deliveryDenom, a.deliveryRate),
            withLift(m, a.expectedRevenue, a.expectedLift),
            m(a.sales),
          ]),
        },
        {
          name: "Merchants leaderboard",
          notes,
          columns: [
            text("#", 5), text("Merchant", 28), text("Leads", 26), text("Lift", 30), text("Confirmation", 16),
            text("Cancellation", 16), text("Delivery", 16), text("Return", 16), text("Expected Revenue", 34), text("Sales", 16),
          ],
          rows: payload.merchants.map((x, i) => [
            i + 1,
            `${x.name} (#${x.merchantId})`,
            leadsText(x.leads, x.hold, x.delayed),
            liftItemsText(x.liftOrders, x.leads, x.upPcs, x.crossPcs),
            ratio(x.confirmed, x.confirmDenom, x.confirmRate),
            ratio(x.cancelled, x.leads, x.cancelRate),
            ratio(x.delivered, x.deliveryDenom, x.deliveryRate),
            ratio(x.returned, x.deliveryDenom, x.returnRate),
            withLift(m, x.expectedRevenue, x.expectedLift),
            m(x.sales),
          ]),
        },
      );
    }
    sheets.push(
      {
        name: "Fulfilment outcomes",
        notes,
        columns: [text("Period", 14), text("Delivered", 12), text("In transit", 12), text("Returned", 12)],
        rows: payload.trend.map((b) => [b.label, b.delivered, b.inTransit, b.returned]),
      },
      {
        name: "Fulfilment scorecard",
        notes,
        columns: [
          text("Period", 14), text("Delivered", 12), text("In transit", 12), text("Returned", 12),
          text("Deliv. rate", 13), text("Return rate", 13),
        ],
        rows: [...payload.trend].reverse().map((b) => [
          b.label,
          b.delivered,
          b.inTransit,
          b.returned,
          rateOnly(b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0, b.deliveryDenom),
          rateOnly(b.deliveryDenom > 0 ? b.returned / b.deliveryDenom : 0, b.deliveryDenom),
        ]),
      },
      {
        name: "Call activity by hour",
        notes,
        columns: [
          { header: "Weekday (UTC)", width: 14 },
          ...HOURS.map((h) => ({ header: `${h}:00`, width: 8, format: "int" as const })),
        ],
        rows: WEEKDAYS.map((day, wd) => [
          day,
          ...Array.from({ length: 24 }, (_, hr) => {
            const cell = payload.callLoad.find((c) => c.weekday === wd && c.hour === hr);
            return cell ? cell.answered + cell.noAnswer + cell.sent : 0;
          }),
        ]),
      },
    );
    return sheets;
  }, [payload, apiInput, isMerchant, m]);

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Insights & performance"
        compact
        data={data}
        buildSheets={buildSheets}
        exportBase="Insights"
        printPdf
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
          {!isMerchant && me_isStaffKind && (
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
