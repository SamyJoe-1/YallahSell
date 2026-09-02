"use client";

import * as React from "react";
import { ReportHeader } from "@/components/analytics/ReportHeader";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard } from "@/components/analytics/ChartCard";
import { PagedTable, type PagedColumn } from "@/components/analytics/PagedTable";
import { useReportFilters } from "@/components/analytics/useReportFilters";
import { exportNotes, type Sheet } from "@/lib/analytics/export";
import {
  agentDailyPerformance,
  bandOf,
  rollupByAgent,
  rollupByDate,
  type AgentDayRow,
  type AgentTotalRow,
  type DateTotalRow,
} from "@/lib/analytics/agents";
import { shortDay, weekdayOf } from "@/lib/analytics/range";
import { delta, duration, money, num, pct, ratio } from "@/lib/analytics/format";
import { useAgentFilters } from "./useAgentFilters";
import { AgentFilterControls, Avatar } from "./AgentFilterControls";
import { AttainmentCell, BandChip } from "./Attainment";

/**
 * AGENT PERFORMANCE — the target board.
 *
 * Three views of ONE row set (`AgentDayRow[]`), which is the point: the agent
 * scorecard, the daily desk numbers and the agent x day detail are the same
 * data grouped three ways, so they cannot disagree. Group by agent to answer
 * "who", by date to answer "when", and the detail grid to answer "which day did
 * this go wrong".
 *
 * PROTOTYPE: rows come from `lib/analytics/agents.ts`. Actuals are a partition
 * of the same daily totals the rest of the dashboard reports; only the targets
 * are new. See that file for how the quota is planned.
 */
export default function AgentsPerformancePage() {
  const data = useReportFilters();
  const { filters, range, prevRange } = data;
  const people = useAgentFilters();

  /** Every (agent, day) in the window — the single source for all three tables. */
  const allRows = React.useMemo(
    () => agentDailyPerformance(filters.countries, range),
    [filters.countries, range],
  );

  /**
   * The same rows for the preceding window, used only for the KPI deltas.
   * Deliberately NOT narrowed by the people controls: "attainment is up 4%" has
   * to mean the desk, or filtering to one agent silently redefines what the
   * arrow is comparing without changing its label.
   */
  const prevRows = React.useMemo(
    () => agentDailyPerformance(filters.countries, prevRange),
    [filters.countries, prevRange],
  );

  /**
   * The people filters are applied ONCE, here, and all three tables read the
   * result. Filtering inside each table would be three chances for the
   * scorecard, the daily board and the detail grid to be describing different
   * subsets of the roster while sitting on the same screen.
   *
   * The attainment band is deliberately evaluated PER DAY here — a band filter
   * means "show me the days that went badly", and re-testing it per grouping
   * would make the agent table and the detail grid disagree about who is in it.
   */
  /**
   * WHO is in scope — agent, team, level, search. Deliberately separate from
   * the attainment band below, because the two are different kinds of filter:
   * this one picks a COHORT of people (and so applies to the comparison window
   * too), while the band picks ROWS BY RESULT inside the window on screen.
   */
  const inCohort = React.useCallback(
    (r: AgentDayRow): boolean => {
      const q = people.query.trim().toLowerCase();
      if (people.agents.length > 0 && !people.agents.includes(r.agentId)) return false;
      if (people.teams.length > 0 && !people.teams.includes(r.team)) return false;
      if (people.seniorities.length > 0 && !people.seniorities.includes(r.seniority)) return false;
      if (q && !`${r.agent} ${r.agentId} ${r.team} ${r.seniority}`.toLowerCase().includes(q)) return false;
      return true;
    },
    [people.agents, people.teams, people.seniorities, people.query],
  );

  /**
   * The people filters are applied ONCE, here, and all three tables read the
   * result. Filtering inside each table would be three chances for the
   * scorecard, the daily board and the detail grid to describe different
   * subsets of the roster while sitting on the same screen.
   */
  const rows = React.useMemo(() => {
    const bandSet = new Set<string>(people.bands);
    return allRows.filter(
      (r) =>
        inCohort(r) &&
        (bandSet.size === 0 || bandSet.has(bandOf(ratio(r.confirmed, r.targetConfirmed)))),
    );
  }, [allRows, inCohort, people.bands]);

  /**
   * The comparison window, narrowed to the same COHORT but never to the band.
   *
   * Like-for-like matters: comparing the Gulf desk this month against the whole
   * platform last month is a delta that measures the filter, not performance.
   * The band is excluded because a band filter selects rows BY the quantity
   * these cards measure — see `bandActive` below, which drops the deltas
   * entirely rather than printing a tautology.
   */
  const prevCohortRows = React.useMemo(() => prevRows.filter(inCohort), [prevRows, inCohort]);
  const bandActive = people.bands.length > 0;

  const byAgent = React.useMemo(() => rollupByAgent(rows), [rows]);
  const byDate = React.useMemo(() => rollupByDate(rows), [rows]);

  const totals = React.useMemo(() => sumRows(rows), [rows]);
  const prevTotals = React.useMemo(() => sumRows(prevCohortRows), [prevCohortRows]);

  const attainment = ratio(totals.confirmed, totals.target);
  const prevAttainment = ratio(prevTotals.confirmed, prevTotals.target);
  const revenueAttainment = ratio(totals.revenue, totals.targetRevenue);
  const prevRevenueAttainment = ratio(prevTotals.revenue, prevTotals.targetRevenue);
  const onTargetRate = ratio(totals.daysOnTarget, Math.max(1, rows.length));
  const prevOnTargetRate = ratio(prevTotals.daysOnTarget, Math.max(1, prevCohortRows.length));
  const agentsOnTarget = byAgent.filter((a) => a.confirmed >= a.targetConfirmed).length;
  const best = byAgent
    .slice()
    .sort((a, b) => ratio(b.confirmed, b.targetConfirmed) - ratio(a.confirmed, a.targetConfirmed))[0];

  /**
   * A single string that changes whenever the row set does. Every table takes
   * it as `resetKey` so paging returns to page 1 — being left on page 9 of a
   * result that now has two pages shows an empty table and reads as a bug.
   */
  const resetKey = `${range.from}|${range.to}|${filters.countries.join(",")}|${people.key}`;

  /* -- columns ------------------------------------------------------------ */

  const agentColumns: Array<PagedColumn<AgentTotalRow>> = [
    {
      key: "agent",
      label: "Agent",
      width: "16rem",
      sortValue: (a) => a.agent,
      render: (a) => (
        <span className="flex items-center gap-2">
          <Avatar name={a.agent} size={26} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold text-[var(--text)]">{a.agent}</span>
            <span className="text-[10.5px] text-[var(--text-muted)]">
              {a.agentId} · {a.team} · {a.seniority}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: "calls",
      label: "Answered / dialled",
      align: "end",
      secondary: true,
      sortValue: (a) => a.answered,
      render: (a) => (
        <span className="tabular-nums">
          {num(a.answered)}
          <span className="text-[11px] text-[var(--text-muted)]"> / {num(a.calls)}</span>
        </span>
      ),
      bar: (a) => a.calls,
    },
    {
      key: "confirmed",
      label: "Confirmed",
      align: "end",
      sortValue: (a) => a.confirmed,
      render: (a) => <span className="font-semibold tabular-nums">{num(a.confirmed)}</span>,
      bar: (a) => a.confirmed,
    },
    {
      key: "target",
      label: "Target",
      align: "end",
      secondary: true,
      sortValue: (a) => a.targetConfirmed,
      render: (a) => <span className="tabular-nums text-[var(--text-muted)]">{num(a.targetConfirmed)}</span>,
    },
    {
      key: "attainment",
      label: "Attainment",
      align: "end",
      width: "9rem",
      sortValue: (a) => ratio(a.confirmed, a.targetConfirmed),
      render: (a) => <AttainmentCell actual={a.confirmed} target={a.targetConfirmed} />,
    },
    {
      key: "onTarget",
      label: "Days on target",
      align: "end",
      secondary: true,
      sortValue: (a) => ratio(a.daysOnTarget, a.days),
      render: (a) => (
        <span className="tabular-nums">
          {a.daysOnTarget}
          <span className="text-[11px] text-[var(--text-muted)]"> / {a.days}</span>
        </span>
      ),
    },
    {
      key: "conv",
      label: "Conversion",
      align: "end",
      secondary: true,
      sortValue: (a) => ratio(a.confirmed, a.answered),
      render: (a) => (
        <span className="tabular-nums text-[var(--text-muted)]">{pct(ratio(a.confirmed, a.answered))}</span>
      ),
    },
    {
      key: "talk",
      label: "Avg talk",
      align: "end",
      secondary: true,
      sortValue: (a) => ratio(a.talkMinutes, a.answered),
      render: (a) => (
        <span className="tabular-nums text-[var(--text-muted)]">
          {duration(ratio(a.talkMinutes, a.answered))}
        </span>
      ),
    },
    {
      key: "revenue",
      label: "Revenue",
      align: "end",
      sortValue: (a) => a.revenue,
      render: (a) => <span className="font-bold tabular-nums text-[var(--text)]">{money(a.revenue)}</span>,
      bar: (a) => a.revenue,
    },
  ];

  const dateColumns: Array<PagedColumn<DateTotalRow>> = [
    {
      key: "date",
      label: "Date",
      width: "9rem",
      sortValue: (d) => d.date,
      render: (d) => (
        <span className="flex flex-col">
          <span className="font-semibold text-[var(--text)]">{shortDay(d.date)}</span>
          <span className="text-[10.5px] text-[var(--text-muted)]">
            {weekdayOf(d.date)} · {d.date}
          </span>
        </span>
      ),
    },
    {
      key: "agents",
      label: "Agents",
      align: "end",
      secondary: true,
      sortValue: (d) => d.agents,
      render: (d) => <span className="tabular-nums text-[var(--text-muted)]">{d.agents}</span>,
    },
    {
      key: "calls",
      label: "Answered / dialled",
      align: "end",
      secondary: true,
      sortValue: (d) => d.answered,
      render: (d) => (
        <span className="tabular-nums">
          {num(d.answered)}
          <span className="text-[11px] text-[var(--text-muted)]"> / {num(d.calls)}</span>
        </span>
      ),
      bar: (d) => d.calls,
    },
    {
      key: "confirmed",
      label: "Confirmed",
      align: "end",
      sortValue: (d) => d.confirmed,
      render: (d) => <span className="font-semibold tabular-nums">{num(d.confirmed)}</span>,
      bar: (d) => d.confirmed,
    },
    {
      key: "target",
      label: "Target",
      align: "end",
      secondary: true,
      sortValue: (d) => d.targetConfirmed,
      render: (d) => <span className="tabular-nums text-[var(--text-muted)]">{num(d.targetConfirmed)}</span>,
    },
    {
      key: "attainment",
      label: "Attainment",
      align: "end",
      width: "9rem",
      sortValue: (d) => ratio(d.confirmed, d.targetConfirmed),
      render: (d) => <AttainmentCell actual={d.confirmed} target={d.targetConfirmed} />,
    },
    {
      key: "onTarget",
      label: "Agents on target",
      align: "end",
      secondary: true,
      sortValue: (d) => ratio(d.agentsOnTarget, d.agents),
      render: (d) => (
        <span className="tabular-nums">
          {d.agentsOnTarget}
          <span className="text-[11px] text-[var(--text-muted)]"> / {d.agents}</span>
        </span>
      ),
    },
    {
      key: "revenue",
      label: "Revenue",
      align: "end",
      sortValue: (d) => d.revenue,
      render: (d) => <span className="font-bold tabular-nums text-[var(--text)]">{money(d.revenue)}</span>,
      bar: (d) => d.revenue,
    },
  ];

  const detailColumns: Array<PagedColumn<AgentDayRow>> = [
    {
      key: "date",
      label: "Date",
      width: "7.5rem",
      sortValue: (r) => r.date,
      render: (r) => (
        <span className="flex flex-col">
          <span className="font-semibold text-[var(--text)]">{shortDay(r.date)}</span>
          <span className="text-[10.5px] text-[var(--text-muted)]">{weekdayOf(r.date)}</span>
        </span>
      ),
    },
    {
      key: "agent",
      label: "Agent",
      width: "14rem",
      sortValue: (r) => r.agent,
      render: (r) => (
        <span className="flex items-center gap-2">
          <Avatar name={r.agent} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-[var(--text)]">{r.agent}</span>
            <span className="text-[10.5px] text-[var(--text-muted)]">{r.team}</span>
          </span>
        </span>
      ),
    },
    {
      key: "calls",
      label: "Answered / dialled",
      align: "end",
      secondary: true,
      sortValue: (r) => r.answered,
      render: (r) => (
        <span className="tabular-nums">
          {num(r.answered)}
          <span className="text-[11px] text-[var(--text-muted)]"> / {num(r.calls)}</span>
        </span>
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
      key: "target",
      label: "Target",
      align: "end",
      sortValue: (r) => r.targetConfirmed,
      render: (r) => <span className="tabular-nums text-[var(--text-muted)]">{num(r.targetConfirmed)}</span>,
    },
    {
      key: "attainment",
      label: "Attainment",
      align: "end",
      width: "8rem",
      sortValue: (r) => ratio(r.confirmed, r.targetConfirmed),
      render: (r) => <AttainmentCell actual={r.confirmed} target={r.targetConfirmed} compact />,
    },
    {
      key: "band",
      label: "Result",
      align: "end",
      secondary: true,
      sortValue: (r) => ratio(r.confirmed, r.targetConfirmed),
      render: (r) => <BandChip actual={r.confirmed} target={r.targetConfirmed} />,
    },
    {
      key: "revenue",
      label: "Revenue",
      align: "end",
      sortValue: (r) => r.revenue,
      render: (r) => <span className="font-semibold tabular-nums text-[var(--text)]">{money(r.revenue)}</span>,
      bar: (r) => r.revenue,
    },
  ];

  /* -- export ------------------------------------------------------------- */

  const buildSheets = React.useCallback((): Sheet[] => {
    const notes = exportNotes("Agent performance", filters, range);
    const scope = [
      people.agents.length > 0 ? `Agents: ${people.agents.join(", ")}` : null,
      people.teams.length > 0 ? `Teams: ${people.teams.join(", ")}` : null,
      people.seniorities.length > 0 ? `Levels: ${people.seniorities.join(", ")}` : null,
      people.bands.length > 0 ? `Attainment: ${people.bands.join(", ")}` : null,
      people.query.trim() ? `Search: ${people.query.trim()}` : null,
    ].filter(Boolean) as string[];
    // The people filters go in the sheet header too — a workbook that says
    // "Agent performance, August" but silently holds only the Gulf desk is a
    // workbook someone will reconcile against the wrong total.
    const allNotes = scope.length > 0 ? [...notes, scope.join(" · ")] : notes;

    return [
      {
        name: "By agent",
        notes: allNotes,
        columns: [
          { header: "Agent ID", width: 10 },
          { header: "Agent", width: 22 },
          { header: "Team", width: 12 },
          { header: "Level", width: 10 },
          { header: "Days", width: 8, format: "int" },
          { header: "Dialled", width: 11, format: "int" },
          { header: "Answered", width: 11, format: "int" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "Target", width: 11, format: "int" },
          { header: "Attainment", width: 12, format: "percent" },
          { header: "Days on target", width: 14, format: "int" },
          { header: "Conversion", width: 12, format: "percent" },
          { header: "Avg talk (min)", width: 14, format: "int" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "Target revenue", width: 15, format: "money" },
          { header: "SLA", width: 10, format: "percent" },
        ],
        rows: byAgent.map((a) => [
          a.agentId,
          a.agent,
          a.team,
          a.seniority,
          a.days,
          a.calls,
          a.answered,
          a.confirmed,
          a.targetConfirmed,
          ratio(a.confirmed, a.targetConfirmed),
          a.daysOnTarget,
          ratio(a.confirmed, a.answered),
          Number(ratio(a.talkMinutes, a.answered).toFixed(1)),
          a.revenue,
          a.targetRevenue,
          a.sla,
        ]),
      },
      {
        name: "By date",
        notes: allNotes,
        columns: [
          { header: "Date", width: 12, format: "date" },
          { header: "Weekday", width: 10 },
          { header: "Agents", width: 9, format: "int" },
          { header: "Dialled", width: 11, format: "int" },
          { header: "Answered", width: 11, format: "int" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "Target", width: 11, format: "int" },
          { header: "Attainment", width: 12, format: "percent" },
          { header: "Agents on target", width: 16, format: "int" },
          { header: "Revenue", width: 14, format: "money" },
          { header: "Target revenue", width: 15, format: "money" },
        ],
        rows: byDate.map((d) => [
          d.date,
          weekdayOf(d.date),
          d.agents,
          d.calls,
          d.answered,
          d.confirmed,
          d.targetConfirmed,
          ratio(d.confirmed, d.targetConfirmed),
          d.agentsOnTarget,
          d.revenue,
          d.targetRevenue,
        ]),
      },
      {
        name: "Agent by day",
        notes: allNotes,
        columns: [
          { header: "Date", width: 12, format: "date" },
          { header: "Agent ID", width: 10 },
          { header: "Agent", width: 22 },
          { header: "Team", width: 12 },
          { header: "Dialled", width: 11, format: "int" },
          { header: "Answered", width: 11, format: "int" },
          { header: "Confirmed", width: 12, format: "int" },
          { header: "Target", width: 11, format: "int" },
          { header: "Attainment", width: 12, format: "percent" },
          { header: "Revenue", width: 14, format: "money" },
        ],
        rows: rows.map((r) => [
          r.date,
          r.agentId,
          r.agent,
          r.team,
          r.calls,
          r.answered,
          r.confirmed,
          r.targetConfirmed,
          ratio(r.confirmed, r.targetConfirmed),
          r.revenue,
        ]),
      },
    ];
  }, [filters, range, people, byAgent, byDate, rows]);

  return (
    <div className="cs-report pb-10">
      <ReportHeader
        title="Agent performance"
        description="Confirmed orders against quota, by agent and by day. Targets come from the planned day, so a quiet Tuesday is still a miss."
        data={data}
        buildSheets={buildSheets}
        exportBase="Agent-performance"
        extra={<AgentFilterControls filters={people} countries={filters.countries} />}
      />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Desk attainment"
          sub="confirmed vs quota"
          tone={attainment >= 1 ? "success" : attainment >= 0.85 ? "amber" : "danger"}
          value={pct(attainment, 0)}
          hasDelta={!bandActive}
          delta={delta(attainment, prevAttainment)}
          footnote={`${num(totals.confirmed)} confirmed against a ${num(totals.target)} target`}
        />
        <StatCard
          label="Agent-days on quota"
          sub={`${agentsOnTarget} of ${byAgent.length} agents over the window`}
          tone={onTargetRate >= 0.5 ? "success" : "amber"}
          value={pct(onTargetRate, 0)}
          hasDelta={!bandActive}
          delta={delta(onTargetRate, prevOnTargetRate)}
          footnote={`${num(totals.daysOnTarget)} of ${num(rows.length)} agent-days hit quota`}
        />
        <StatCard
          label="Top performer"
          sub={best ? `${best.team} · ${best.seniority}` : "—"}
          tone="violet"
          value={best ? best.agent : "—"}
          hasDelta={false}
          footnote={
            best
              ? `${pct(ratio(best.confirmed, best.targetConfirmed), 0)} of quota · ${money(best.revenue)}`
              : "No agent in scope"
          }
        />
        <StatCard
          label="Revenue vs plan"
          sub="delivered"
          tone={revenueAttainment >= 1 ? "success" : "amber"}
          value={money(totals.revenue)}
          hasDelta={!bandActive}
          delta={delta(revenueAttainment, prevRevenueAttainment)}
          footnote={`plan ${money(totals.targetRevenue)} · ${pct(revenueAttainment, 0)} attained`}
        />
      </div>

      {bandActive && (
        <p className="mt-2 text-[11.5px] text-[var(--text-muted)]">
          An attainment band is active, so these totals cover only the agent-days
          in that band — and the period comparison is hidden, because filtering
          rows by their result and then comparing that result to another period
          measures the filter rather than the desk.
        </p>
      )}

      <div className="mt-3 grid grid-cols-1 gap-3">
        <ChartCard
          title="Agent scorecard"
          description="Grouped by agent — one row per person for the whole window. Attainment bars stop at the quota, so 100% is the same position down the column."
          footer="Sort any column. Targets are per-agent quotas, not an equal split — a Lead carries a stretch factor a first-month junior does not."
        >
          <PagedTable
            rows={byAgent}
            columns={agentColumns}
            rowKey={(a) => a.agentId}
            defaultSort={{ key: "attainment", dir: "desc" }}
            defaultPageSize={10}
            numbered
            minWidth={980}
            noun="agents"
            resetKey={resetKey}
            empty="No agent matches these filters."
          />
        </ChartCard>

        <ChartCard
          title="Daily desk performance"
          description="Grouped by date — one row per day in the window, newest first. On “This month” that is one row per day of the month."
          footer="Weekends carry a higher plan than mid-week: the target follows the demand curve rather than being a flat daily number."
        >
          <PagedTable
            rows={byDate}
            columns={dateColumns}
            rowKey={(d) => d.date}
            defaultSort={{ key: "date", dir: "desc" }}
            defaultPageSize={10}
            minWidth={900}
            noun="days"
            resetKey={resetKey}
            empty="No day matches these filters."
          />
        </ChartCard>

        <ChartCard
          title="Agent by day"
          description={`Every agent-day in the window — ${num(rows.length)} rows. This is the grid you open when a day looks wrong and you need to know whose day it was.`}
          footer="Filter by attainment band to jump straight to the misses, then sort by date to see whether they cluster."
        >
          <PagedTable
            rows={rows}
            columns={detailColumns}
            rowKey={(r) => `${r.date}|${r.agentId}`}
            defaultSort={{ key: "date", dir: "desc" }}
            defaultPageSize={25}
            minWidth={880}
            noun="agent-days"
            resetKey={resetKey}
            empty="No agent-day matches these filters."
          />
        </ChartCard>
      </div>
    </div>
  );
}

/**
 * Window totals for a set of agent-days.
 *
 * A named function rather than an inline reduce because BOTH windows are summed
 * here — a hand-rolled second copy for the comparison period is exactly how a
 * delta ends up measuring two subtly different things.
 */
function sumRows(rows: AgentDayRow[]) {
  return rows.reduce(
    (acc, r) => {
      acc.confirmed += r.confirmed;
      acc.target += r.targetConfirmed;
      acc.revenue += r.revenue;
      acc.targetRevenue += r.targetRevenue;
      acc.calls += r.calls;
      acc.answered += r.answered;
      acc.talk += r.talkMinutes;
      if (r.confirmed >= r.targetConfirmed) acc.daysOnTarget += 1;
      return acc;
    },
    {
      confirmed: 0,
      target: 0,
      revenue: 0,
      targetRevenue: 0,
      calls: 0,
      answered: 0,
      talk: 0,
      daysOnTarget: 0,
    },
  );
}
