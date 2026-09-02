"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard } from "@/components/analytics/ChartCard";
import { RankTable } from "@/components/analytics/RankTable";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import {
  BarChart,
  FunnelChart,
  HeatMap,
  LineChart,
  RadialGauge,
  SERIES,
  STATUS_COLOR,
} from "@/components/charts";
import { exportNotes, type Sheet } from "@/lib/analytics/export";
import {
  agentPerformance,
  bucketTotals,
  carrierPerformance,
  callHeatmap,
  type AgentRow,
  type CarrierRow,
} from "@/lib/analytics/mock";
import { compact, delta, duration, money, num, pct, ratio } from "@/lib/analytics/format";

/**
 * INSIGHTS & PERFORMANCE — the operational view.
 *
 * Reports answers "how much did we make". This page answers "where is it
 * leaking": which step of the funnel loses the most, which agents convert,
 * which carrier is quietly eating the margin in returns. Every panel is about
 * a RATE, not a total, because that is what an operator can actually act on.
 */

const HOURS = Array.from({ length: 24 }, (_, h) => `${h}`.padStart(2, "0"));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function InsightsPage() {
  const data = useReportFilters();
  const { filters, range, buckets, rows, totals, prevTotals } = data;

  const series = React.useMemo(() => bucketTotals(buckets, rows), [buckets, rows]);
  const agents = React.useMemo(
    () => agentPerformance(filters.countries, range),
    [filters.countries, range],
  );
  const carriers = React.useMemo(
    () => carrierPerformance(filters.countries, range),
    [filters.countries, range],
  );
  const heat = React.useMemo(() => callHeatmap(filters.countries, range), [filters.countries, range]);

  /* Rates, each with its previous-period counterpart for the delta chips. */
  const confirmRate = ratio(totals.confirmed, totals.orders);
  const prevConfirmRate = ratio(prevTotals.confirmed, prevTotals.orders);
  const settled = totals.delivered + totals.returned;
  const deliveryRate = ratio(totals.delivered, settled);
  const prevDeliveryRate = ratio(prevTotals.delivered, prevTotals.delivered + prevTotals.returned);
  const returnRate = ratio(totals.returned, settled);
  const prevReturnRate = ratio(prevTotals.returned, prevTotals.delivered + prevTotals.returned);
  const answerRate = ratio(totals.answered, totals.calls);
  const avgTalk = ratio(totals.talkMinutes, totals.answered);
  const prevAvgTalk = ratio(prevTotals.talkMinutes, prevTotals.answered);
  const callsPerOrder = ratio(totals.calls, totals.confirmed);
  const returnCost = totals.returned * ratio(totals.shippingCost, Math.max(1, totals.shipped)) * 2;

  const labels = buckets.map((b) => b.label);

  /** The bar the leaderboard is coloured against — see the Conversion column. */
  const teamAverage = ratio(totals.confirmed, totals.answered);

  const buildSheets = React.useCallback((): Sheet[] => {
    const notes = exportNotes("Insights & performance", filters, range);
    return [
      {
        name: "Funnel",
        notes,
        columns: [
          { header: "Stage", width: 20 },
          { header: "Count", width: 13, format: "int" },
          { header: "Step conversion", width: 16, format: "percent" },
          { header: "Overall conversion", width: 18, format: "percent" },
        ],
        rows: (() => {
          const stages: Array<[string, number]> = [
            ["Visits", totals.visits],
            ["Add to cart", totals.addToCart],
            ["Checkout started", totals.checkout],
            ["Leads captured", totals.leads],
            ["Confirmed", totals.confirmed],
            ["Shipped", totals.shipped],
            ["Delivered", totals.delivered],
          ];
          const top = stages[0][1];
          return stages.map(([name, value], i) => [
            name,
            value,
            i === 0 ? 1 : ratio(value, stages[i - 1][1]),
            ratio(value, top),
          ]);
        })(),
      },
      {
        name: "Agents",
        notes,
        columns: [
          { header: "Agent", width: 22 },
          { header: "Team", width: 12 },
          { header: "Calls", width: 11, format: "int" },
          { header: "Answered", width: 12, format: "int" },
          { header: "Answer rate", width: 13, format: "percent" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "Conversion", width: 13, format: "percent" },
          { header: "Avg talk (min)", width: 14, format: "int" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "SLA", width: 10, format: "percent" },
        ],
        rows: agents.map((a) => [
          a.name,
          a.team,
          a.calls,
          a.answered,
          ratio(a.answered, a.calls),
          a.confirmed,
          ratio(a.confirmed, a.answered),
          Number(a.avgTalk.toFixed(1)),
          a.revenue,
          a.sla,
        ]),
      },
      {
        name: "Carriers",
        notes,
        columns: [
          { header: "Carrier", width: 18 },
          { header: "Delivered", width: 12, format: "int" },
          { header: "In transit", width: 12, format: "int" },
          { header: "Returned", width: 11, format: "int" },
          { header: "Delivery rate", width: 14, format: "percent" },
          { header: "On time", width: 11, format: "percent" },
          { header: "Avg days", width: 11, format: "int" },
          { header: "Cost / parcel", width: 14, format: "money" },
        ],
        rows: carriers.map((c) => [
          c.name,
          c.delivered,
          c.inTransit,
          c.returned,
          ratio(c.delivered, c.delivered + c.returned),
          c.onTime,
          Number(c.avgDays.toFixed(1)),
          Number(c.costPerParcel.toFixed(2)),
        ]),
      },
      {
        name: "Call load",
        notes,
        columns: [
          { header: "Weekday", width: 12 },
          ...HOURS.map((h) => ({ header: `${h}:00`, width: 8, format: "int" as const })),
        ],
        rows: heat.map((row, i) => [WEEKDAYS[i], ...row]),
      },
    ];
  }, [filters, range, totals, agents, carriers, heat]);

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Insights & performance"
        description="Where the funnel leaks and who closes it — conversion, fulfilment and call-centre performance for the selected window."
        data={data}
        buildSheets={buildSheets}
        exportBase="Insights"
      />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Confirmation rate"
          sub="leads to confirmed"
          tone="brand"
          value={pct(confirmRate)}
          delta={delta(confirmRate, prevConfirmRate)}
          trend={series.map((t) => ratio(t.confirmed, t.orders))}
          footnote={`${num(totals.cancelled)} leads never made it past the call`}
        />
        <StatCard
          label="Delivery rate"
          sub="of settled parcels"
          tone="success"
          value={pct(deliveryRate)}
          delta={delta(deliveryRate, prevDeliveryRate)}
          trend={series.map((t) => ratio(t.delivered, t.delivered + t.returned))}
          footnote={`${compact(Math.max(0, totals.shipped - settled))} parcels still in transit`}
        />
        <StatCard
          label="Return rate"
          sub="refused or undeliverable"
          tone="danger"
          value={pct(returnRate)}
          delta={delta(returnRate, prevReturnRate)}
          invertDelta
          trend={series.map((t) => ratio(t.returned, t.delivered + t.returned))}
          footnote={`~${money(returnCost)} of round-trip shipping burned`}
        />
        <StatCard
          label="Average handling time"
          sub="per answered call"
          tone="violet"
          value={duration(avgTalk)}
          delta={delta(avgTalk, prevAvgTalk)}
          invertDelta
          trend={series.map((t) => ratio(t.talkMinutes, t.answered))}
          footnote={`${callsPerOrder.toFixed(1)} calls per confirmed order`}
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-[1fr_1.15fr]">
        <ChartCard
          title="Conversion funnel"
          description="Every stage as a share of the traffic that entered it, and of the traffic that entered the funnel."
          footer="The biggest single drop is the one worth a week of work; the rest are worth a meeting."
        >
          <FunnelChart
            format={compact}
            stages={[
              { label: "Visits", value: totals.visits, color: SERIES[4], hint: "storefront" },
              { label: "Add to cart", value: totals.addToCart, color: SERIES[0] },
              { label: "Checkout started", value: totals.checkout, color: SERIES[3] },
              { label: "Leads captured", value: totals.leads, color: SERIES[7], hint: "order form" },
              { label: "Confirmed", value: totals.confirmed, color: STATUS_COLOR.confirmed, hint: "call centre" },
              { label: "Shipped", value: totals.shipped, color: STATUS_COLOR.shipped },
              { label: "Delivered", value: totals.delivered, color: STATUS_COLOR.delivered, hint: "cash in" },
            ]}
          />
        </ChartCard>

        <div className="grid grid-cols-1 gap-3">
          <ChartCard
            title="Operational health"
            description="The four rates the operation is steered by. Colour is against target, not against last week."
          >
            <div className="grid grid-cols-2 gap-3 py-1 sm:grid-cols-4">
              <RadialGauge
                value={confirmRate}
                label="Confirmation"
                caption="target 70%"
                thresholds={{ bad: 0.5, good: 0.7 }}
              />
              <RadialGauge
                value={deliveryRate}
                label="Delivery"
                caption="target 80%"
                thresholds={{ bad: 0.65, good: 0.8 }}
              />
              <RadialGauge
                value={answerRate}
                label="Answer rate"
                caption="target 85%"
                thresholds={{ bad: 0.7, good: 0.85 }}
              />
              <RadialGauge
                value={returnRate}
                label="Returns"
                caption="keep under 18%"
                invert
                thresholds={{ good: 0.18, bad: 0.28 }}
              />
            </div>
          </ChartCard>

          <ChartCard
            title="Confirmation and delivery over time"
            description="Two rates on one 0–100% axis; they are directly comparable, so they belong on the same scale."
          >
            <LineChart
              height={188}
              labels={labels}
              formatY={(n) => `${(n * 100).toFixed(0)}%`}
              ariaLabel="Confirmation and delivery rate over time"
              series={[
                {
                  key: "confirm",
                  label: "Confirmation rate",
                  values: series.map((t) => ratio(t.confirmed, t.orders)),
                  color: STATUS_COLOR.confirmed,
                  area: true,
                  format: (n) => pct(n),
                },
                {
                  key: "delivery",
                  label: "Delivery rate",
                  values: series.map((t) => ratio(t.delivered, t.delivered + t.returned)),
                  color: STATUS_COLOR.delivered,
                  format: (n) => pct(n),
                },
              ]}
            />
          </ChartCard>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3">
        <ChartCard
          title="Call-centre leaderboard"
          description={`Ranked by confirmed orders. Conversion is against ANSWERED calls — ranking on dialled calls rewards spraying the list. Coloured against the ${pct(teamAverage)} team average.`}
          footer={`${agents.length} agents active in this window · full table on the "Agents" sheet.`}
        >
          <RankTable
            ranked
            rows={agents}
            rowKey={(a: AgentRow) => a.name}
            limit={6}
            columns={[
              {
                key: "agent",
                label: "Agent",
                render: (a: AgentRow) => (
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold text-[var(--text)]">{a.name}</span>
                    <span className="text-[10.5px] text-[var(--text-muted)]">{a.team} desk</span>
                  </span>
                ),
              },
              {
                key: "calls",
                label: "Calls",
                align: "end",
                render: (a: AgentRow) => (
                  <span className="tabular-nums text-[var(--text-muted)]">
                    {num(a.answered)}
                    <span className="text-[11px]"> / {num(a.calls)}</span>
                  </span>
                ),
                bar: (a: AgentRow) => a.calls,
              },
              {
                key: "confirmed",
                label: "Confirmed",
                align: "end",
                render: (a: AgentRow) => <span className="font-medium tabular-nums">{num(a.confirmed)}</span>,
                bar: (a: AgentRow) => a.confirmed,
              },
              {
                key: "conv",
                label: "Conversion",
                align: "end",
                render: (a: AgentRow) => {
                  const r = ratio(a.confirmed, a.answered);
                  /**
                   * Banded against the PLATFORM average for this window, not
                   * against a fixed 70%. A COD desk needs three-odd answered
                   * calls per confirmation, so the real rate sits near 40% —
                   * a hard band painted the whole leaderboard red, which tells
                   * a supervisor nothing about who to coach.
                   */
                  const tone =
                    r >= teamAverage * 1.12
                      ? "text-emerald-600 dark:text-emerald-400"
                      : r >= teamAverage * 0.9
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400";
                  return <span className={`font-semibold tabular-nums ${tone}`}>{pct(r)}</span>;
                },
              },
              {
                key: "talk",
                label: "Avg talk",
                align: "end",
                render: (a: AgentRow) => (
                  <span className="tabular-nums text-[var(--text-muted)]">{duration(a.avgTalk)}</span>
                ),
              },
              {
                key: "revenue",
                label: "Revenue",
                align: "end",
                render: (a: AgentRow) => (
                  <span className="font-bold tabular-nums text-[var(--text)]">{money(a.revenue)}</span>
                ),
                bar: (a: AgentRow) => a.revenue,
              },
            ]}
          />
        </ChartCard>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <ChartCard
            title="Carrier outcomes"
            description="Parcels handed to each delivery company, and what came of them."
          >
            <BarChart
              height={236}
              stacked
              labels={carriers.map((c) => c.name)}
              formatY={compact}
              ariaLabel="Parcel outcomes per carrier"
              series={[
                {
                  key: "delivered",
                  label: "Delivered",
                  values: carriers.map((c) => c.delivered),
                  color: STATUS_COLOR.delivered,
                },
                {
                  key: "transit",
                  label: "In transit",
                  values: carriers.map((c) => c.inTransit),
                  color: STATUS_COLOR.shipped,
                },
                {
                  key: "returned",
                  label: "Returned",
                  values: carriers.map((c) => c.returned),
                  color: STATUS_COLOR.returned,
                },
              ]}
            />
          </ChartCard>

          <ChartCard
            title="Carrier scorecard"
            description="On-time is measured against each lane's promised window, not a flat number of days."
          >
            <RankTable
              rows={carriers}
              rowKey={(c: CarrierRow) => c.name}
              columns={[
                {
                  key: "name",
                  label: "Carrier",
                  render: (c: CarrierRow) => (
                    <span className="font-semibold text-[var(--text)]">{c.name}</span>
                  ),
                },
                {
                  key: "rate",
                  label: "Delivery",
                  align: "end",
                  render: (c: CarrierRow) => (
                    <span className="font-semibold tabular-nums">
                      {pct(ratio(c.delivered, c.delivered + c.returned))}
                    </span>
                  ),
                  bar: (c: CarrierRow) => ratio(c.delivered, c.delivered + c.returned),
                },
                {
                  key: "ontime",
                  label: "On time",
                  align: "end",
                  render: (c: CarrierRow) => (
                    <span
                      className={
                        c.onTime >= 0.9
                          ? "tabular-nums text-emerald-600 dark:text-emerald-400"
                          : c.onTime >= 0.78
                            ? "tabular-nums text-amber-600 dark:text-amber-400"
                            : "tabular-nums text-red-600 dark:text-red-400"
                      }
                    >
                      {pct(c.onTime)}
                    </span>
                  ),
                },
                {
                  key: "days",
                  label: "Avg days",
                  align: "end",
                  render: (c: CarrierRow) => (
                    <span className="tabular-nums text-[var(--text-muted)]">{c.avgDays.toFixed(1)}</span>
                  ),
                },
                {
                  key: "cost",
                  label: "Cost / parcel",
                  align: "end",
                  render: (c: CarrierRow) => (
                    <span className="font-medium tabular-nums">{money(c.costPerParcel, true)}</span>
                  ),
                },
              ]}
            />
          </ChartCard>
        </div>

        <ChartCard
          title="Call load by hour and weekday"
          description="Where the phones actually ring — the input to a staffing roster, not a vanity chart."
          footer="One hue, varying in intensity: a busy hour is not a bad hour, so a red-to-green ramp would be lying."
        >
          <HeatMap
            values={heat}
            rowLabels={WEEKDAYS}
            colLabels={HOURS}
            colLabelStep={2}
            format={(n) => `${num(n)} calls`}
            ariaLabel="Calls by hour and weekday"
          />
        </ChartCard>
      </div>
    </div>
  );
}
