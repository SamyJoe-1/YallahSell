"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, Eye, EyeOff, Layers, Trash2, Headset, Plus, Store, Upload, ShoppingCart } from "lucide-react";
import { DataTable } from "@/components/table/DataTable";
import type { Column, FilterDef, RowAction } from "@/components/table/types";
import { OrderStatusBadge } from "@/app/(dash)/orders/OrderStatusBadge";
import { PartnersDialog } from "@/components/clients/PartnersDialog";
import { ClientOrdersDialog } from "@/components/clients/ClientOrdersDialog";
import { CreateClientOrderDialog } from "@/components/clients/CreateClientOrderDialog";
import { CreateClientDialog } from "@/components/clients/CreateClientDialog";
import { money, pct } from "@/components/clients/format";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { fetchDialCodes, type DialCode } from "@/lib/api/geo";
import { STATUS_KEY, TYPE_LABEL, type OrderStatus, type OrderType } from "@/lib/api/orders";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ClientGroupsDialog, GroupPickerDialog } from "@/components/clients/GroupDialogs";
import { pollClientsExportJob, startClientsExport, deleteClient, fetchClients, setClientsHidden, fetchClientGroupFilterOptions, type ClientRow, type ClientView } from "@/lib/api/clients";
import { fetchOrderMarketers, searchOrderProducts } from "@/lib/api/orders";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/**
 * Clients — ONE page, five sidebar views (`?view=`), the shared <DataTable>.
 *
 *   (none)  All          every client that is not hidden
 *   active  Active       clients with at least one order still running
 *   junk    Junk Leads   clients whose every order was cancelled
 *   fresh   Fresh Leads  clients with no orders at all
 *   hidden  Hidden       clients a staff member hid
 *
 * A merchant gets the same page scoped server-side to clients who ordered from
 * HIM (his orders' numbers only) and loses Merchants / Agents / Create order /
 * Hide — the server refuses those too; here they are simply not offered.
 *
 * Column rules: Junk Leads drops Confirmed / Delivered / Returned / COD (they
 * are all zero by definition); Fresh Leads drops the order and every number.
 */

const asList = (v: string | string[] | undefined): string[] | undefined =>
  v == null || v === "" ? undefined : Array.isArray(v) ? (v.length ? v : undefined) : [v];

const VIEWS: ClientView[] = ["all", "active", "junk", "fresh", "hidden"];

const CLIENT_HEARTBEAT = (
  <span className="relative inline-flex h-2.5 w-2.5 shrink-0" aria-hidden>
    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-500 opacity-60" />
    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary-500" />
  </span>
);

export default function ClientsPage() {
  const { t, locale } = useI18n();
  const user = useDashboardUser();
  const params = useSearchParams();
  const perms = user?.permissions ?? [];
  const staff = perms.includes("clients.view");
  // An agent: only the clients of the groups assigned to him (View + Create order).
  const agentView = !staff && perms.includes("clients.viewGroups");
  const canExport = perms.includes("clients.export");
  const requested = params.get("view") as ClientView | null;
  const view: ClientView =
    requested && VIEWS.includes(requested) && (staff || (agentView && requested !== "hidden") || requested === "active" || requested === "junk")
      ? requested
      : "all";

  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const [partners, setPartners] = React.useState<{ kind: "merchants" | "agents"; row: ClientRow } | null>(null);
  const [viewFor, setViewFor] = React.useState<ClientRow | null>(null);
  const [orderFor, setOrderFor] = React.useState<ClientRow | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [deleteFor, setDeleteFor] = React.useState<ClientRow | null>(null);
  const [groupsFor, setGroupsFor] = React.useState<ClientRow | null>(null);
  const [groupMode, setGroupMode] = React.useState<{ mode: "add" | "remove"; ids: string[] } | null>(null);
  const [indexing, setIndexing] = React.useState(false);

  const [countries, setCountries] = React.useState<DialCode[]>([]);
  React.useEffect(() => {
    let cancelled = false;
    fetchDialCodes()
      .then((l) => !cancelled && setCountries(l))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const flags = React.useMemo(
    () => new Map(countries.map((c) => [c.countryId, c.flagSvg])),
    [countries],
  );

  // Default sort is COD, biggest first (the server applies it too; this just puts it in
  // the URL so the header shows the arrow). Junk / Fresh have no COD column.
  React.useEffect(() => {
    const u = new URL(window.location.href);
    // Read the view from the URL itself: this can fire during a client-side view
    // switch, before the new `view` has propagated.
    const v = u.searchParams.get("view");
    if (v === "junk" || v === "fresh") return;
    if (u.searchParams.has("sort")) return;
    u.searchParams.set("sort", "cod");
    u.searchParams.set("dir", "desc");
    window.history.replaceState(null, "", u.toString());
  }, [view]);

  const load = React.useCallback(
    (q: URLSearchParams) =>
      fetchClients(q, view).then((r) => {
        setIndexing(r.indexing);
        return r;
      }),
    [view],
  );

  const hide = React.useCallback(
    (row: ClientRow, hidden: boolean) => {
      setClientsHidden([row.id], hidden)
        .then(() => {
          notify.success(t(hidden ? "clients.hiddenDone" : "clients.unhiddenDone"));
          refresh();
        })
        .catch((e: Error) => notify.error(e.message));
    },
    [t, refresh],
  );

  const showOrderCols = view !== "fresh";
  const showWinCols = view !== "fresh" && view !== "junk";

  const columns: Array<Column<ClientRow>> = React.useMemo(() => {
    const num = (n: number, total: number): React.ReactNode => (
      <span className="tabular-nums">
        <span className="font-semibold">{n}</span>{" "}
        <span className="text-xs text-[var(--text-muted)]">{pct(n, total)}%</span>
      </span>
    );
    const cols: Array<Column<ClientRow>> = [
      {
        key: "id",
        label: t("col.id"),
        primary: true,
        sortable: true,
        render: (c) => <span className="font-semibold">{c.id}</span>,
      },
      {
        // Same cell as the Client column on /orders: name over flag + full number.
        key: "client",
        label: t("clients.col.contact"),
        render: (c) => {
          const flag = c.countryId != null ? flags.get(c.countryId) : null;
          return (
            <span className="grid">
              <span title={c.name} className="w-0 min-w-full truncate font-medium">
                {c.name}
              </span>
              <span className="whitespace-nowrap text-xs text-[var(--text-body)]">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  {flag && (
                    // eslint-disable-next-line @next/next/no-img-element -- 14px static flag
                    <img src={flag} alt="" width={14} height={10} className="shrink-0 rounded-[2px]" />
                  )}
                  <span dir="ltr" className="tabular-nums">
                    {c.phoneCode ? `+${c.phoneCode} ` : ""}
                    {c.phoneNational}
                  </span>
                </span>
              </span>
            </span>
          );
        },
      },
    ];

    // Line 1: the client's group widget (click = every group it is in); line 2: when
    // the CLIENT was created (not the order) — every view, Fresh Leads included. A
    // merchant has no groups, so for him it stays the plain Creation column.
    const showGroup = staff || agentView;
    cols.push({
      key: "creation",
      sortable: true,
      label: t(showGroup ? "clients.col.group" : "clients.col.creation"),
      render: (c) => (
        <span className="grid justify-items-start gap-0.5 whitespace-nowrap">
          {showGroup &&
            (c.groups.length > 0 ? (
              <button
                type="button"
                title={c.groups.map((g) => g.name).join(", ")}
                onClick={(e) => {
                  e.stopPropagation();
                  setGroupsFor(c);
                }}
                className="inline-flex max-w-[11rem] items-center gap-1 rounded-full bg-primary-500/10 px-2 py-0.5 text-[11px] font-semibold text-primary-600 transition hover:bg-primary-500/20 dark:text-primary-300"
              >
                <span className="truncate">{c.groups[0].name}</span>
                {c.groups.length > 1 && <span className="shrink-0">+{c.groups.length - 1}</span>}
              </button>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">—</span>
            ))}
          <span className="text-[11px] text-[var(--text-muted)]">
            {new Date(c.createdAt).toLocaleString([], {
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </span>
      ),
    });

    if (view === "fresh") {
      // Live orders are 0 here by definition; this counts ARCHIVED ones too, so
      // "never ordered" and "had orders that were deleted" can be told apart.
      cols.push({
        key: "allOrders",
        label: t("clients.col.allOrders"),
        render: (c) => <span className="font-semibold tabular-nums">{c.allOrders ?? 0}</span>,
      });
    }

    if (showOrderCols) {
      cols.push({
        key: "order",
        label: t("clients.col.order"),
        sortable: true,
        render: (c) => {
          const o = c.lastOrder;
          if (!o) return <span className="text-[var(--text-muted)]">—</span>;
          return (
            <span className="grid gap-1">
              <span className="flex items-center gap-1.5">
                <OrderStatusBadge
                  status={o.status as OrderStatus}
                  label={t(STATUS_KEY[o.status as OrderStatus])}
                  title={`${o.idLabel} · ${TYPE_LABEL[o.type as OrderType] ?? o.type}`}
                />
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                {new Date(o.createdAt).toLocaleDateString()}
                {o.finishedAt ? (
                  <span
                    title={new Date(o.finishedAt).toLocaleString()}
                    className="inline-flex shrink-0 text-primary-500"
                  >
                    <BadgeCheck className="h-4 w-4 fill-primary-500/15" strokeWidth={2.2} aria-hidden />
                  </span>
                ) : (
                  CLIENT_HEARTBEAT
                )}
              </span>
            </span>
          );
        },
      });
      cols.push({
        key: "cancelled",
        sortable: true,
        label: t("clients.col.cancelled"),
        render: (c) => num(c.cancelled, c.total),
      });
      if (showWinCols) {
        cols.push(
          { key: "confirmed", sortable: true, label: t("clients.col.confirmed"), render: (c) => num(c.confirmed, c.total) },
          { key: "delivered", sortable: true, label: t("clients.col.delivered"), render: (c) => num(c.delivered, c.total) },
          { key: "returned", sortable: true, label: t("clients.col.returned"), render: (c) => num(c.returned, c.total) },
          {
            key: "cod",
            sortable: true,
            label: t("clients.col.cod"),
            render: (c) => (
              <span className="grid">
                <span className="whitespace-nowrap font-semibold tabular-nums">{money(c.codLocal, c.currencySymbol)}</span>
                <span className="whitespace-nowrap text-[10px] text-[var(--text-muted)]">
                  {t("clients.sales", { amount: money(c.salesLocal, c.currencySymbol) })}
                </span>
              </span>
            ),
          },
        );
      }
    }
    return cols;
  }, [t, flags, showOrderCols, showWinCols, staff, agentView]);

  const rowActions: Array<RowAction<ClientRow>> = React.useMemo(() => {
    const a: Array<RowAction<ClientRow>> = [
      {
        key: "view",
        label: t("clients.view"),
        icon: <Eye className="h-4 w-4" />,
        tone: "success",
        onSelect: (r) => setViewFor(r),
        hidden: (r) => r.total === 0,
      },
    ];
    if (agentView) {
      // An agent: View + Create order, nothing else.
      a.push({
        key: "createOrder",
        label: t("clients.createOrder"),
        icon: <ShoppingCart className="h-4 w-4" />,
        tone: "primary",
        permission: "orders.create",
        onSelect: (r) => setOrderFor(r),
      });
    }
    if (staff && view === "fresh") {
      // Fresh Leads: three direct buttons, no Options menu.
      return [
        {
          key: "createOrder",
          label: t("clients.createOrder"),
          icon: <ShoppingCart className="h-4 w-4" />,
          tone: "primary",
          permission: "orders.create",
          onSelect: (r) => setOrderFor(r),
        },
        {
          key: "hide",
          label: t("clients.hide"),
          icon: <EyeOff className="h-4 w-4" />,
          tone: "warning",
          permission: "clients.hide",
          onSelect: (r) => hide(r, true),
        },
        {
          key: "delete",
          label: t("clients.delete"),
          icon: <Trash2 className="h-4 w-4" />,
          tone: "danger",
          permission: "clients.delete",
          onSelect: (r) => setDeleteFor(r),
        },
      ];
    }
    if (staff) {
      a.push(
        {
          key: "merchants",
          label: t("clients.merchants"),
          icon: <Store className="h-4 w-4" />,
          tone: "info",
          menu: true,
          onSelect: (r) => setPartners({ kind: "merchants", row: r }),
          hidden: (r) => r.total === 0,
        },
        {
          key: "agents",
          label: t("clients.agents"),
          icon: <Headset className="h-4 w-4" />,
          tone: "secondary",
          menu: true,
          onSelect: (r) => setPartners({ kind: "agents", row: r }),
          hidden: (r) => r.total === 0,
        },
        {
          key: "createOrder",
          label: t("clients.createOrder"),
          icon: <ShoppingCart className="h-4 w-4" />,
          tone: "primary",
          menu: true,
          permission: "orders.create",
          onSelect: (r) => setOrderFor(r),
        },
        {
          key: "hide",
          label: t(view === "hidden" ? "clients.unhide" : "clients.hide"),
          icon: view === "hidden" ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />,
          tone: view === "hidden" ? "success" : "warning",
          afterMenu: true,
          permission: "clients.hide",
          onSelect: (r) => hide(r, view !== "hidden"),
        },
      );
    }
    return a;
  }, [t, staff, agentView, view, hide]);

  // Group options: staff see every group, an agent only his own (server-scoped).
  const [groupOpts, setGroupOpts] = React.useState<Array<{ id: number; name: string }>>([]);
  React.useEffect(() => {
    if (!staff && !agentView) return;
    let cancelled = false;
    fetchClientGroupFilterOptions()
      .then((l) => !cancelled && setGroupOpts(l))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [staff, agentView]);

  // value → label for the chip row of the async pickers (merchants / products).
  const asyncLabels = React.useRef(new Map<string, string>());
  const [, setLabelTick] = React.useState(0);
  const loadMerchants = React.useCallback(async (q: string) => {
    const rows = await fetchOrderMarketers(q);
    rows.forEach((m) => asyncLabels.current.set(`m:${m.id}`, m.label));
    setLabelTick((n) => n + 1);
    return rows.map((m) => ({ value: m.id, label: m.label }));
  }, []);
  const loadProducts = React.useCallback(
    async (q: string) => {
      const rows = await searchOrderProducts(q);
      const out = rows.map((p) => {
        const label = (locale === "ar" ? p.titleAr : p.titleEn) || p.titleEn || p.titleAr;
        asyncLabels.current.set(`p:${p.productId}`, label);
        return { value: String(p.productId), label };
      });
      setLabelTick((n) => n + 1);
      return out;
    },
    [locale],
  );

  const filters: FilterDef[] = React.useMemo(() => {
    const statusKeys: OrderStatus[] = ["pending", "processing", "no_answer", "delayed", "confirmed", "wfd", "dip", "delivered", "returned", "cancelled"];
    const fs: FilterDef[] = [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: t("clients.searchHint") },
      {
        key: "statuses",
        label: t("col.status"),
        kind: "tagselect",
        options: statusKeys.map((s) => ({ value: s, label: t(STATUS_KEY[s]) })),
        placeholder: t("col.status"),
      },
    ];
    if (staff) {
      fs.push({
        key: "merchantIds",
        label: t("orders.filter.marketer"),
        kind: "asyncmultiselect",
        inlineCell: true,
        loadOptions: loadMerchants,
        resolveLabel: (v: string) => asyncLabels.current.get(`m:${v}`),
        placeholder: t("orders.filter.marketer"),
      });
    }
    fs.push({
      key: "productIds",
      label: t("orders.filter.product"),
      kind: "asyncmultiselect",
      inlineCell: true,
      loadOptions: loadProducts,
      resolveLabel: (v: string) => asyncLabels.current.get(`p:${v}`),
      placeholder: t("orders.filter.product"),
    });
    if (staff || agentView) {
      fs.push({
        key: "groupIds",
        label: t("clients.col.group"),
        kind: "tagselect",
        placeholder: t("clients.col.group"),
        options: groupOpts.map((g) => ({ value: String(g.id), label: g.name })),
      });
    }
    return fs;
  }, [t, staff, agentView, groupOpts, loadMerchants, loadProducts]);

  return (
    <>
      {indexing && (
        <p className="mb-3 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-sm text-warning">
          {t("clients.indexing")}
        </p>
      )}
      <DataTable<ClientRow>
        title={`${t("clients.title")} · ${t(
          (
            {
              all: "nav.clientsAll",
              active: "nav.clientsActive",
              junk: "nav.clientsJunk",
              fresh: "nav.clientsFresh",
              hidden: "nav.clientsHidden",
            } as const
          )[view],
        )}`}
        columns={columns}
        filters={filters}
        rowKey={(c) => c.id}
        load={load}
        refreshKey={refreshKey}
        rowActions={rowActions}
        bulkActions={[
          {
            key: "setGroup",
            label: t("clients.setGroup"),
            icon: <Layers className="h-4 w-4" />,
            permission: "clients.groups",
            onSelect: (rows) => setGroupMode({ mode: "add", ids: rows.map((r) => r.id) }),
          },
          {
            key: "removeGroup",
            label: t("clients.removeGroup"),
            icon: <Layers className="h-4 w-4" />,
            permission: "clients.groups",
            onSelect: (rows) => setGroupMode({ mode: "remove", ids: rows.map((r) => r.id) }),
          },
        ]}
        exportKind={canExport ? "clients" : undefined}
        exportArgs={(state) => ({
          tab: view,
          search: (state.values.search as string) || undefined,
          statuses: asList(state.values.statuses),
          merchantIds: asList(state.values.merchantIds),
          productIds: asList(state.values.productIds),
          groupIds: asList(state.values.groupIds),
          perPage: state.perPage,
        })}
        exportApi={{ start: startClientsExport, poll: pollClientsExportJob }}
        headerActions={[
          {
            key: "import",
            label: t("act.importClients"),
            href: "/clients/import",
            variant: "outline",
            permission: "clients.create",
            icon: <Upload className="h-4 w-4" />,
          },
          {
            key: "create",
            label: t("act.createClient"),
            onSelect: () => setCreateOpen(true),
            variant: "primary",
            permission: "clients.create",
            icon: <Plus className="h-4 w-4" />,
          },
        ]}
      />

      <PartnersDialog
        kind={partners?.kind ?? "merchants"}
        clientId={partners?.row.id ?? null}
        clientName={partners?.row.name ?? ""}
        onClose={() => setPartners(null)}
      />
      <ClientOrdersDialog
        clientId={viewFor?.id ?? null}
        clientName={viewFor?.name ?? ""}
        onClose={() => setViewFor(null)}
      />
      <CreateClientOrderDialog
        client={orderFor ? { id: orderFor.id, name: orderFor.name, countryId: orderFor.countryId } : null}
        onClose={() => setOrderFor(null)}
        onDone={refresh}
      />
      <ClientGroupsDialog client={groupsFor} onClose={() => setGroupsFor(null)} />
      <GroupPickerDialog
        mode={groupMode?.mode ?? null}
        clientIds={groupMode?.ids ?? []}
        onClose={() => setGroupMode(null)}
        onDone={refresh}
      />
      <ConfirmDialog
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        title={t("clients.deleteTitle")}
        body={t("clients.deleteBody", { name: deleteFor?.name ?? "" })}
        confirmLabel={t("clients.delete")}
        tone="danger"
        t={t}
        onConfirm={async () => {
          if (!deleteFor) return;
          try {
            await deleteClient(deleteFor.id);
            notify.success(t("clients.deleted"));
            setDeleteFor(null);
            refresh();
          } catch (e) {
            notify.error((e as Error).message);
          }
        }}
      />
      <CreateClientDialog open={createOpen} onClose={() => setCreateOpen(false)} onDone={refresh} />
    </>
  );
}
