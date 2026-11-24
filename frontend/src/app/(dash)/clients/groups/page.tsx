"use client";

import * as React from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { DataTable } from "@/components/table/DataTable";
import type { Column, FilterDef, RowAction } from "@/components/table/types";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { GroupAgentsDialog, GroupFormDialog } from "@/components/clients/GroupDialogs";
import { money, pct } from "@/components/clients/format";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { deleteClientGroup, fetchClientGroups, type ClientGroupRow } from "@/lib/api/clients";

/**
 * Groups — every group with its clients COUNT and its clients' summed numbers,
 * laid out like the Clients table (Name replaces Contact, Clients replaces
 * Creation). COD / Sales are in the group's one currency, or USD when it mixes
 * several. Edit renames; Delete unsets the group from every client; Agents
 * assigns it so an agent sees only the clients of his groups.
 */
export default function ClientGroupsPage() {
  const { t } = useI18n();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const [form, setForm] = React.useState<{ open: boolean; group: ClientGroupRow | null }>({
    open: false,
    group: null,
  });
  const [agentsFor, setAgentsFor] = React.useState<ClientGroupRow | null>(null);
  const [deleteFor, setDeleteFor] = React.useState<ClientGroupRow | null>(null);

  const columns: Array<Column<ClientGroupRow>> = React.useMemo(() => {
    const num = (n: number, total: number): React.ReactNode => (
      <span className="tabular-nums">
        <span className="font-semibold">{n}</span>{" "}
        <span className="text-xs text-[var(--text-muted)]">{pct(n, total)}%</span>
      </span>
    );
    return [
      { key: "id", label: t("col.id"), primary: true, render: (g) => <span className="font-semibold">{g.id}</span> },
      {
        key: "name",
        label: t("groups.col.name"),
        render: (g) => <span className="font-medium">{g.name}</span>,
      },
      {
        key: "clients",
        label: t("groups.col.clients"),
        render: (g) => <span className="font-semibold tabular-nums">{g.clients}</span>,
      },
      {
        key: "agents",
        label: t("groups.col.agents"),
        render: (g) =>
          g.agents.length === 0 ? (
            <span className="text-[var(--text-muted)]">—</span>
          ) : (
            <span className="text-xs">{g.agents.map((a) => a.name).join(", ")}</span>
          ),
      },
      { key: "cancelled", label: t("clients.col.cancelled"), render: (g) => num(g.cancelled, g.total) },
      { key: "confirmed", label: t("clients.col.confirmed"), render: (g) => num(g.confirmed, g.total) },
      { key: "delivered", label: t("clients.col.delivered"), render: (g) => num(g.delivered, g.total) },
      { key: "returned", label: t("clients.col.returned"), render: (g) => num(g.returned, g.total) },
      {
        key: "cod",
        label: t("clients.col.cod"),
        render: (g) => (
          <span className="grid">
            <span className="whitespace-nowrap font-semibold tabular-nums">{money(g.cod, g.currencySymbol)}</span>
            <span className="whitespace-nowrap text-[10px] text-[var(--text-muted)]">
              {t("clients.sales", { amount: money(g.sales, g.currencySymbol) })}
            </span>
          </span>
        ),
      },
    ];
  }, [t]);

  const rowActions: Array<RowAction<ClientGroupRow>> = React.useMemo(
    () => [
      {
        key: "edit",
        label: t("groups.edit"),
        icon: <Pencil className="h-4 w-4" />,
        tone: "primary",
        onSelect: (g) => setForm({ open: true, group: g }),
      },
      {
        key: "agents",
        label: t("groups.assign"),
        icon: <Users className="h-4 w-4" />,
        tone: "info",
        onSelect: (g) => setAgentsFor(g),
      },
      {
        key: "delete",
        label: t("groups.delete"),
        icon: <Trash2 className="h-4 w-4" />,
        tone: "danger",
        onSelect: (g) => setDeleteFor(g),
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [{ key: "search", label: t("table.filters"), kind: "search" }],
    [t],
  );

  return (
    <>
      <DataTable<ClientGroupRow>
        title={t("groups.title")}
        columns={columns}
        filters={filters}
        showDate={false}
        rowKey={(g) => String(g.id)}
        load={fetchClientGroups}
        refreshKey={refreshKey}
        rowActions={rowActions}
        headerActions={[
          {
            key: "create",
            label: t("groups.create"),
            onSelect: () => setForm({ open: true, group: null }),
            variant: "primary",
            permission: "clients.groups",
            icon: <Plus className="h-4 w-4" />,
          },
        ]}
      />
      <GroupFormDialog
        open={form.open}
        group={form.group}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onDone={refresh}
      />
      <GroupAgentsDialog group={agentsFor} onClose={() => setAgentsFor(null)} onDone={refresh} />
      <ConfirmDialog
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        title={t("groups.deleteTitle")}
        body={t("groups.deleteBody", { name: deleteFor?.name ?? "" })}
        confirmLabel={t("groups.delete")}
        tone="danger"
        t={t}
        onConfirm={async () => {
          if (!deleteFor) return;
          try {
            await deleteClientGroup(deleteFor.id);
            notify.success(t("groups.deleted"));
            setDeleteFor(null);
            refresh();
          } catch (e) {
            notify.error((e as Error).message);
          }
        }}
      />
    </>
  );
}
