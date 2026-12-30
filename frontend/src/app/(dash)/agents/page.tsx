"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  CountWidget,
  MerchantStatusCell,
  OrdersPaceCell,
  RatesCell,
  RegisteredCell,
} from "../users/merchant-cells";
import { CallSpreadAlert } from "./CallSpreadAlert";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, TwoLine, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import type { MerchantStats } from "@/lib/api/admin";
import { Avatar } from "@/components/profile/Avatar";
import { CountryFlag } from "@/lib/flag";
import {
  fetchAgents,
  fetchAgentStats,
  hasDateWindow,
  setAgentActive,
  type AgentRow,
} from "@/lib/api/agents-team";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

/**
 * AGENTS — the supervisor's view of the call-center team.
 *
 * Cloned from `/users` on purpose, NOT a filter on it: a supervisor must never
 * hold `users.view`, and this page has its own grants (`agents.*`) and its own
 * API (`adminAgents`) that only ever returns accounts whose roles are all in
 * {Supervisor, Agent, Super Agent}. Sharing the Users page would have meant one
 * permission change away from a supervisor listing merchants and admins.
 *
 * The buttons below only HIDE what the server would refuse — the server checks
 * the grant and the target's team membership on every call.
 */

function BanIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.6 5.6 12.8 12.8" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function BoxIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5Z" />
      <path d="M3 7.5 12 12l9-4.5M12 12v9" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}

const SELF_MSG = "You cannot change access for your own account.";

const fullName = (u: AgentRow): string =>
  `${u.firstName} ${u.lastName}`.trim() || u.username;

/** What the orders / calls column counts. A date filter wins over Period. */
type Span = "today" | "48h" | "all" | "dated";
const spanOf = (q: { get(key: string): string | null }): Span => {
  if (hasDateWindow(q)) return "dated";
  const period = q.get("period");
  return period === "all" || period === "48h" ? period : "today";
};

type Row = AgentRow & { stats?: MerchantStats; span: Span; query: URLSearchParams };

/** The page plus each agent's assigned-order figures. */
async function loadAgents(q: URLSearchParams) {
  const page = await fetchAgents(q);
  const span = spanOf(q);
  // Needs `agents.viewReports`; without it the list still works.
  const stats = await fetchAgentStats(page.rows.map((r) => r.id), q).catch(() => []);
  const byId = new Map(stats.map((s) => [s.merchantId, s]));
  return { ...page, rows: page.rows.map((r): Row => ({ ...r, stats: byId.get(r.id), span, query: q })) };
}

export default function AgentsPage() {
  const span = spanOf(useSearchParams());
  const total = span === "all" || span === "dated";
  const { t } = useI18n();
  const router = useAppRouter();
  const toggleAccess = useRowDialog<Row>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  const columns: Array<Column<Row>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.user"),
        render: (u) => (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar
              src={u.avatar}
              firstName={u.firstName}
              lastName={u.lastName}
              username={u.username}
              size={28}
            />
            <TwoLine
              primary={
                <span>
                  {fullName(u)}
                  <span className="ms-1.5 inline-block align-middle">
                    <CallSpreadAlert
                      // A new filter starts the pop-up afresh.
                      key={u.query.toString()}
                      agentId={u.id}
                      worked={u.stats?.worked}
                      waiting={u.stats?.waiting}
                      name={fullName(u)}
                      query={u.query}
                    />
                  </span>
                  {u.isSelf && (
                    <span className="ms-1.5 rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                      You
                    </span>
                  )}
                </span>
              }
              secondary={`#${u.id} @${u.username}`}
            />
          </span>
        ),
      },
      {
        key: "contact",
        sortable: true,
        label: t("col.contact"),
        secondary: true,
        render: (u) => (
          <span className="flex min-w-0 items-center gap-2">
            <CountryFlag code={u.countryCode} className="shrink-0 rounded-[2px] ring-1 ring-black/10 dark:ring-white/15" size={18} />
            <TwoLine
              primary={<span className="text-xs">{u.email}</span>}
              secondary={
                u.phone ? (
                  <a
                    href={`https://wa.me/${u.phone.replace(/[^\d]/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="hover:text-[var(--color-primary)] hover:underline"
                    title={t("cell.whatsapp")}
                  >
                    {u.phone}
                  </a>
                ) : undefined
              }
            />
          </span>
        ),
      },
      {
        // The PRIMARY role only — replaces the Users page's Roles +
        // Account Manager columns.
        key: "account",
        sortable: true,
        label: t("col.agentAccount"),
        render: (u) =>
          u.accountRoleName ? (
            <Pill tone="info">{u.accountRoleName}</Pill>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">-</span>
          ),
      },
      {
        key: "orders48h",
        sortable: true,
        label: t(total ? "col.ordersCallsAll" : span === "48h" ? "col.ordersCalls48h" : "col.ordersCallsToday"),
        // Two lines in one cell: assigned orders, then the calls logged, each
        // against its own 30-day daily average.
        render: (u) => {
          const s = u.stats;
          if (!s) return "—";
          const day = u.span === "today";
          const orders = {
            tone: "info" as const,
            icon: (
              <span title={t("col.ordersAll")} aria-label={t("col.ordersAll")} role="img">
                <BoxIcon />
              </span>
            ),
          };
          const calls = {
            tone: "warning" as const,
            icon: (
              <span title={t("cell.calls")} aria-label={t("cell.calls")} role="img">
                <PhoneIcon />
              </span>
            ),
          };
          return (
            <span className="flex flex-col items-start gap-1">
              {u.span === "all" || u.span === "dated" ? (
                <>
                  <CountWidget {...orders} count={s.orders} />
                  <CountWidget {...calls} count={s.calls ?? 0} />
                </>
              ) : (
                <>
                  <OrdersPaceCell
                    stats={s}
                    t={t}
                    widget={orders}
                    {...(day && { days: 1, recent: s.ordersToday ?? 0, hint: "cell.ordersPaceToday" as const })}
                  />
                  <OrdersPaceCell
                    stats={{ orders48h: s.calls48h ?? 0, orders30d: s.calls30d ?? 0 }}
                    t={t}
                    hint={day ? "cell.callsPaceToday" : "cell.callsPace"}
                    widget={calls}
                    {...(day && { days: 1, recent: s.callsToday ?? 0 })}
                  />
                </>
              )}
            </span>
          );
        },
      },
      {
        key: "stats30d",
        sortable: true,
        label: t(total ? "col.statsAll" : "col.stats30d"),
        render: (u) => <RatesCell stats={u.stats} t={t} />,
      },
      {
        key: "status",
        sortable: true,
        label: t("col.status"),
        render: (u) => <MerchantStatusCell row={u} t={t} />,
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.joined"),
        secondary: true,
        render: (u) => (
          <span title={u.createdByLabel ? `by ${u.createdByLabel}` : undefined}>
            <RegisteredCell row={u} t={t} />
          </span>
        ),
      },
    ],
    [t, span, total],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "handle, name, email, phone…" },
      {
        // Beside the date range, as on Orders: it dates the agents' ORDERS.
        key: "dateField",
        label: t("orders.filter.dateField"),
        kind: "select",
        options: [
          { value: "created", label: t("orders.dateField.created") },
          { value: "updated", label: t("orders.dateField.updated") },
          { value: "confirmed", label: t("orders.dateField.confirmed") },
          { value: "delivered", label: t("orders.dateField.delivered") },
          { value: "cancelled", label: t("orders.dateField.cancelled") },
          { value: "calls", label: t("orders.dateField.calls") },
        ],
      },
      {
        key: "roleKey",
        label: t("col.agentAccount"),
        kind: "select",
        options: [
          { value: "supervisor", label: "Supervisor" },
          { value: "agent", label: "Agent" },
          { value: "super-agent", label: "Super Agent" },
        ],
      },
      {
        key: "status",
        label: t("col.status"),
        kind: "select",
        options: [
          { value: "busy", label: t("status.active") },
          { value: "idle", label: t("cell.idle") },
        ],
      },
      {
        // Unset = today (rates: 30 days). A date range wins over it.
        key: "period",
        label: t("filter.period"),
        kind: "select",
        placeholder: t("filter.agentWindows"),
        options: [
          { value: "48h", label: t("filter.merchantWindows") },
          { value: "all", label: t("filter.allTime") },
        ],
      },
      {
        key: "active",
        label: t("col.access"),
        kind: "select",
        options: [
          { value: "true", label: t("users.access.enabled") },
          { value: "false", label: t("users.access.disabled") },
        ],
      },
    ],
    [t],
  );

  return (
    <>
      <DataTable<Row>
        singleLine
        defaultSort="orders48h"
        title={t("page.agents")}
        columns={columns}
        filters={filters}
        rowKey={(u) => u.id}
        load={loadAgents}
        refreshKey={refreshKey}
        headerActions={[
          {
            key: "create",
            label: "Add agent",
            permission: "agents.create",
            onSelect: () => router.push("/agents/create"),
          },
        ]}
        rowActions={[
          {
            // This agent's own report — the same Analytics page, scoped
            // server-side to them (`agents.viewReports` + team membership).
            key: "analytics",
            label: t("act.analytics"),
            icon: <ChartIcon />,
            tone: "success",
            permission: "agents.viewReports",
            onSelect: (u) => router.push(`/analytics?agentId=${u.id}`),
          },
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            permission: "agents.edit",
            onSelect: (u) => router.push(`/agents/${u.id}/edit`),
          },
          {
            key: "disable",
            label: t("act.disable"),
            icon: <BanIcon />,
            tone: "danger",
            permission: "agents.setStatus",
            // Shown on your own row too; clicking it explains instead of acting
            // (the server refuses it as well).
            onSelect: (u) => (u.isSelf ? notify.warning(SELF_MSG) : toggleAccess.show(u)),
            hidden: (u) => !u.active,
          },
          {
            key: "activate",
            label: t("act.activate"),
            icon: <CheckIcon />,
            tone: "warning",
            permission: "agents.setStatus",
            onSelect: (u) => (u.isSelf ? notify.warning(SELF_MSG) : toggleAccess.show(u)),
            hidden: (u) => u.active,
          },
        ]}
      />

      {(() => {
        const row = toggleAccess.row;
        const disabling = row?.active === true;
        const name = row ? `@${row.username}` : "";
        return (
          <ConfirmDialog
            open={toggleAccess.open}
            onClose={toggleAccess.close}
            tone={disabling ? "danger" : "default"}
            title={t(disabling ? "users.disable.title" : "users.activate.title")}
            body={t(disabling ? "users.disable.body" : "users.activate.body", { name })}
            confirmLabel={t(disabling ? "act.disable" : "act.activate")}
            t={t}
            onConfirm={async () => {
              if (!row) return;
              await setAgentActive(row.id, !row.active);
              refresh();
            }}
          />
        );
      })()}
    </>
  );
}
