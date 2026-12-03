"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard } from "@/components/analytics/ChartCard";
import { PagedTable, type PagedColumn } from "@/components/analytics/PagedTable";
import { RateCell } from "@/components/analytics/RateCell";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import { Avatar } from "@/components/profile/Avatar";
import type { Sheet } from "@/lib/analytics/export";
import { fetchDialCodes } from "@/lib/api/geo";
import {
  fetchAgentsPerformance,
  type AgentPerfAgent,
  type AgentPerfDate,
  type AgentPerfDetail,
  type AgentPerfPayload,
} from "@/lib/api/agents-performance";
import { liftFraction, compact, delta, fmtMoney, num, pct, signed } from "@/lib/analytics/format";
import { change, ratio, rateOnly, withLift } from "@/lib/analytics/sheetText";
import { LiftLine } from "@/components/analytics/LiftLine";

/**
 * AGENT PERFORMANCE — the roster view, wired to real orders + order_contacts.
 *
 * One row set, three grains: byAgent (the scorecard), byDate (the desk
 * board), detail (agent x day). All three come off the same request, so they
 * cannot disagree.
 */
export default function AgentsPerformancePage() {
  const data = useReportFilters();
  const { apiInput } = data;

  const [codeToId, setCodeToId] = React.useState<Map<string, number>>(new Map());
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => setCodeToId(new Map(list.map((d) => [d.code, d.countryId]))))
      .catch(() => undefined);
  }, []);

  const [payload, setPayload] = React.useState<AgentPerfPayload | null>(null);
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
    fetchAgentsPerformance({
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
        if (alive) setError(e.message || "Could not load agent performance.");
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
  const trend = React.useMemo(() => payload?.trend ?? [], [payload]);
  const labels = React.useMemo(() => trend.map((b) => b.label), [trend]);
  const byAgent = React.useMemo(() => payload?.byAgent ?? [], [payload]);
  const byDate = React.useMemo(() => payload?.byDate ?? [], [payload]);
  const detail = React.useMemo(() => payload?.detail ?? [], [payload]);

  const resetKey = `${apiInput.from}|${apiInput.to}|${queryKey}`;

  const buildSheets = React.useCallback((): Sheet[] => {
    if (!payload) return [];
    const notes = [
      `YallahSell — Agent performance`,
      `Window: ${apiInput.from} to ${apiInput.to} · date type ${apiInput.dateField}`,
      `Markets: ${apiInput.countryCodes.length ? apiInput.countryCodes.join(", ") : "All"}`,
      `Currency: ${payload.displayCurrencySymbol} (${payload.displayCurrency})${payload.converted ? " (converted)" : ""}`,
      `Generated: ${new Date().toLocaleString("en-GB")}`,
    ];
    const sm = payload.summary;
    const col = (header: string, width: number) => ({ header, width });
    return [
      {
        name: "Overview",
        notes,
        columns: [col("Card", 20), col("Value", 16), col("Change", 11)],
        rows: [
          ["Active agents", compact(sm.activeAgents), change(sm.activeAgents, sm.activeAgentsPrev)],
          ["Answer rate", pct(sm.answerRate), change(sm.answerRate, sm.answerRatePrev)],
          ["Confirm rate", pct(sm.confirmRate), change(sm.confirmRate, sm.confirmRatePrev)],
          ["Revenue", m(sm.revenue), change(Number(sm.revenue), Number(sm.revenuePrev))],
        ],
      },
      {
        name: "Agent scorecard",
        notes,
        columns: [
          col("Agent", 28), col("Days active", 12), col("Answered / reachable", 22), col("Confirmed", 18),
          col("Delivered", 18), col("Expected Revenue", 34), col("Sales", 16),
        ],
        rows: byAgent.map((a) => [
          `${a.name} (@${a.username})`,
          a.daysActive,
          ratio(a.answered, a.answered + a.noAnswer, a.answerRate),
          ratio(a.confirmed, a.confirmDenom, a.confirmRate),
          ratio(a.delivered, a.deliveryDenom, a.deliveryRate),
          withLift(m, a.expectedRevenue, a.expectedLift),
          m(a.sales),
        ]),
      },
      {
        name: "Daily desk performance",
        notes,
        columns: [
          col("Date", 12), col("Active agents", 14), col("Answered / reachable", 22), col("Confirmed", 18),
          col("Delivered", 18), col("Expected Revenue", 34), col("Sales", 16),
        ],
        rows: byDate.map((d) => [
          d.date,
          d.activeAgents,
          ratio(d.answered, d.answered + d.noAnswer, d.answerRate),
          ratio(d.confirmed, d.confirmDenom, d.confirmRate),
          ratio(d.delivered, d.deliveryDenom, d.deliveryRate),
          withLift(m, d.expectedRevenue, d.expectedLift),
          m(d.sales),
        ]),
      },
      {
        name: "Agent by day",
        notes,
        columns: [
          col("Date", 12), col("Agent", 28), col("Answered", 12), col("Confirmed", 12),
          col("Delivered", 12), col("Expected Revenue", 34), col("Sales", 16),
        ],
        rows: detail.map((r) => [
          r.date,
          `${r.name} (@${r.username})`,
          rateOnly(r.answerRate, r.answered + r.noAnswer),
          r.confirmed,
          r.delivered,
          withLift(m, r.expectedRevenue, r.expectedLift),
          m(r.sales),
        ]),
      },
    ];
  }, [payload, apiInput, byAgent, byDate, detail, m]);

  /* -- columns -------------------------------------------------------------- */

  const agentColumns: Array<PagedColumn<AgentPerfAgent>> = [
    {
      key: "agent",
      label: "Agent",
      width: "16rem",
      sortValue: (a) => a.name,
      render: (a) => (
        <span className="flex min-w-0 items-center gap-2">
          <Avatar src={a.avatar} username={a.username} firstName={a.name.split(" ")[0]} lastName={a.name.split(" ").slice(1).join(" ")} size={28} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold text-[var(--text)]">{a.name}</span>
            <span className="truncate text-[10.5px] text-[var(--text-muted)]">@{a.username}</span>
          </span>
        </span>
      ),
    },
    {
      key: "days",
      label: "Days active",
      align: "end",
      secondary: true,
      sortValue: (a) => a.daysActive,
      render: (a) => <span className="tabular-nums text-[var(--text-muted)]">{a.daysActive}</span>,
    },
    {
      key: "calls",
      label: "Answered / reachable",
      align: "end",
      secondary: true,
      sortValue: (a) => a.answered,
      render: (a) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="tabular-nums">
            {num(a.answered)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(a.answered + a.noAnswer)}</span>
          </span>
          <RateCell value={a.answerRate} denom={a.answered + a.noAnswer} className="text-[11px] font-semibold" />
        </span>
      ),
      bar: (a) => a.answered + a.noAnswer,
    },
    {
      key: "confirmed",
      label: "Confirmed",
      align: "end",
      sortValue: (a) => a.confirmed,
      render: (a) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-semibold tabular-nums">
            {num(a.confirmed)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(a.confirmDenom)}</span>
          </span>
          <RateCell value={a.confirmRate} denom={a.confirmDenom} className="text-[11px] font-semibold" />
        </span>
      ),
      bar: (a) => a.confirmed,
    },
    {
      key: "delivered",
      label: "Delivered",
      align: "end",
      sortValue: (a) => a.delivered,
      render: (a) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(a.delivered)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(a.deliveryDenom)}</span>
          </span>
          <RateCell value={a.deliveryRate} denom={a.deliveryDenom} className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "expected",
      label: "Expected Revenue",
      align: "end",
      sortValue: (a) => Number(a.expectedRevenue),
      render: (a) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-semibold tabular-nums text-[var(--text-muted)]">{m(a.expectedRevenue)}</span>
          <LiftLine lift={a.expectedLift} revenue={a.expectedRevenue} m={m} />
        </span>
      ),
      bar: (a) => Number(a.expectedRevenue),
    },
    {
      key: "sales",
      label: "Sales",
      align: "end",
      sortValue: (a) => Number(a.sales),
      render: (a) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-bold tabular-nums text-[var(--text)]">{m(a.sales)}</span>
        </span>
      ),
      bar: (a) => Number(a.sales),
    },
  ];

  const dateColumns: Array<PagedColumn<AgentPerfDate>> = [
    {
      key: "date",
      label: "Date",
      width: "8rem",
      sortValue: (d) => d.date,
      render: (d) => <span className="font-semibold text-[var(--text)]">{d.date}</span>,
    },
    {
      key: "agents",
      label: "Active agents",
      align: "end",
      secondary: true,
      sortValue: (d) => d.activeAgents,
      render: (d) => <span className="tabular-nums text-[var(--text-muted)]">{d.activeAgents}</span>,
    },
    {
      key: "calls",
      label: "Answered / reachable",
      align: "end",
      secondary: true,
      sortValue: (d) => d.answered,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="tabular-nums">
            {num(d.answered)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.answered + d.noAnswer)}</span>
          </span>
          <RateCell value={d.answerRate} denom={d.answered + d.noAnswer} className="text-[11px] font-semibold" />
        </span>
      ),
      bar: (d) => d.answered + d.noAnswer,
    },
    {
      key: "confirmed",
      label: "Confirmed",
      align: "end",
      sortValue: (d) => d.confirmed,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-semibold tabular-nums">
            {num(d.confirmed)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.confirmDenom)}</span>
          </span>
          <RateCell value={d.confirmRate} denom={d.confirmDenom} className="text-[11px] font-semibold" />
        </span>
      ),
      bar: (d) => d.confirmed,
    },
    {
      key: "delivered",
      label: "Delivered",
      align: "end",
      sortValue: (d) => d.delivered,
      render: (d) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(d.delivered)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.deliveryDenom)}</span>
          </span>
          <RateCell value={d.deliveryRate} denom={d.deliveryDenom} className="text-[11px] font-semibold" />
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
          <span className="font-semibold tabular-nums text-[var(--text-muted)]">{m(d.expectedRevenue)}</span>
          <LiftLine lift={d.expectedLift} revenue={d.expectedRevenue} m={m} />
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
          <span className="font-bold tabular-nums text-[var(--text)]">{m(d.sales)}</span>
        </span>
      ),
      bar: (d) => Number(d.sales),
    },
  ];

  const detailColumns: Array<PagedColumn<AgentPerfDetail>> = [
    {
      key: "date",
      label: "Date",
      width: "7rem",
      sortValue: (r) => r.date,
      render: (r) => <span className="font-semibold text-[var(--text)]">{r.date}</span>,
    },
    {
      key: "agent",
      label: "Agent",
      width: "14rem",
      sortValue: (r) => r.name,
      render: (r) => (
        <span className="flex min-w-0 items-center gap-2">
          <Avatar src={r.avatar} username={r.username} firstName={r.name.split(" ")[0]} lastName={r.name.split(" ").slice(1).join(" ")} size={24} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-[var(--text)]">{r.name}</span>
            <span className="truncate text-[10.5px] text-[var(--text-muted)]">@{r.username}</span>
          </span>
        </span>
      ),
    },
    {
      key: "calls",
      label: "Answered",
      align: "end",
      secondary: true,
      sortValue: (r) => r.answered,
      render: (r) => (
        <RateCell value={r.answerRate} denom={r.answered + r.noAnswer} className="tabular-nums" />
      ),
    },
    {
      key: "confirmed",
      label: "Confirmed",
      align: "end",
      sortValue: (r) => r.confirmed,
      render: (r) => <span className="font-semibold tabular-nums">{num(r.confirmed)}</span>,
      bar: (r) => r.confirmed,
    },
    {
      key: "delivered",
      label: "Delivered",
      align: "end",
      sortValue: (r) => r.delivered,
      render: (r) => <span className="tabular-nums text-[var(--text-muted)]">{num(r.delivered)}</span>,
    },
    {
      key: "expected",
      label: "Expected Revenue",
      align: "end",
      sortValue: (r) => Number(r.expectedRevenue),
      render: (r) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-semibold tabular-nums text-[var(--text-muted)]">{m(r.expectedRevenue)}</span>
          <LiftLine lift={r.expectedLift} revenue={r.expectedRevenue} m={m} />
        </span>
      ),
      bar: (r) => Number(r.expectedRevenue),
    },
    {
      key: "sales",
      label: "Sales",
      align: "end",
      sortValue: (r) => Number(r.sales),
      render: (r) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-bold tabular-nums text-[var(--text)]">{m(r.sales)}</span>
        </span>
      ),
      bar: (r) => Number(r.sales),
    },
  ];

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Agent performance"
        compact
        data={data}
        buildSheets={buildSheets}
        exportBase="Agent-performance"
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
          <StatCard
            label="Active agents"
            tone="brand"
            value={s ? compact(s.activeAgents) : "—"}
            delta={s ? delta(s.activeAgents, s.activeAgentsPrev) : null}
            trend={trend.map((b) => b.activeAgents)}
            trendLabels={labels}
            format={compact}
          />
          <StatCard
            label="Answer rate"
            sub="sent excluded"
            tone="violet"
            value={s ? pct(s.answerRate) : "—"}
            delta={s ? delta(s.answerRate, s.answerRatePrev) : null}
            trend={trend.map((b) => (b.answered + b.noAnswer > 0 ? b.answered / (b.answered + b.noAnswer) : 0))}
            trendLabels={labels}
            format={(n) => pct(n)}
          />
          <StatCard
            label="Confirm rate"
            sub="excl. duplicated/pending/logistic"
            tone="success"
            value={s ? pct(s.confirmRate) : "—"}
            delta={s ? delta(s.confirmRate, s.confirmRatePrev) : null}
            trend={trend.map((b) => (b.confirmDenom > 0 ? b.confirmed / b.confirmDenom : 0))}
            trendLabels={labels}
            format={(n) => pct(n)}
          />
          <StatCard
            label="Revenue"
            sub="delivered"
            tone="amber"
            value={s ? m(s.revenue, { compact: true }) : "—"}
            delta={s ? delta(Number(s.revenue), Number(s.revenuePrev)) : null}
            trend={trend.map((b) => Number(b.revenue))}
            trendLabels={labels}
            format={(n) => m(n, { compact: true })}
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3">
          <ChartCard title="Agent scorecard">
            <PagedTable
              rows={byAgent}
              columns={agentColumns}
              rowKey={(a) => a.agentId}
              defaultSort={{ key: "confirmed", dir: "desc" }}
              defaultPageSize={10}
              numbered
              minWidth={880}
              noun="agents"
              resetKey={resetKey}
              empty="No agent in this window."
            />
          </ChartCard>

          <ChartCard title="Daily desk performance">
            <PagedTable
              rows={byDate}
              columns={dateColumns}
              rowKey={(d) => d.date}
              defaultSort={{ key: "date", dir: "desc" }}
              defaultPageSize={10}
              minWidth={820}
              noun="days"
              resetKey={resetKey}
              empty="No day in this window."
            />
          </ChartCard>

          <ChartCard title="Agent by day">
            <PagedTable
              rows={detail}
              columns={detailColumns}
              rowKey={(r) => `${r.date}|${r.agentId}`}
              defaultSort={{ key: "date", dir: "desc" }}
              defaultPageSize={25}
              minWidth={780}
              noun="rows"
              resetKey={resetKey}
              empty="No agent-day in this window."
            />
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
