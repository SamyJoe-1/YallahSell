"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import {
  ChipRow,
  DateCell,
  Num,
  Pill,
  StatusPill,
  TwoLine,
} from "@/components/table/cells";
import { CountryFlag } from "@/lib/flag";
import { COUNTRIES } from "@/lib/countries";
import { Avatar } from "@/components/profile/Avatar";
import type {
  Column,
  FilterDef,
  FilterOption,
  BulkAction,
} from "@/components/table/types";
import { fetchAccountManagers, fetchManagedCounts, fetchMerchantStats, fetchRoleOptions, fetchUser, fetchUsers, type AdminUserRow } from "@/lib/api/admin";
import {
  setUserActive,
  mintAccessLink,
  assignAccountManager,
} from "@/lib/api/admin-mutations";
import { AssignAccountManagerDialog } from "./AssignAccountManagerDialog";
import {
  MerchantStatusCell,
  OrdersPaceCell,
  RatesCell,
  RegisteredCell,
  type MerchantRow,
} from "./merchant-cells";
import { ManagedMerchantsModal } from "./ManagedMerchantsModal";
import { notify } from "@/lib/notify";
import { groupFor, USER_GROUPS } from "@/lib/dashboard/user-groups";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

// Same source as the create/edit user forms (`@/lib/countries`).
const COUNTRY_FILTER_OPTIONS: FilterOption[] = COUNTRIES.map((c) => ({
  value: c.code,
  label: c.name,
}));

const MERCHANT_ROLE_KEYS =USER_GROUPS.find((g) => g.slug === "merchants")?.roleKeys ?? [];
import { useI18n } from "@/lib/i18n";
import { EditIcon, EyeIcon, TrashIcon } from "@/components/table/cells";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/** Analytics — bar chart. */
function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}

/**
 * ONE view serves All Users and, each on its own route with its own columns,
 * Merchants (`merchants`) and Operation (`operation`).
 *
 * The sidebar department entries differ only in `?group=`, which resolves through
 * USER_GROUPS to a set of role KEYS. Four near-identical page files would be
 * four places to fix the next column change; the sidebar highlighting still
 * works because it matches on the query string, so "Finance" stays active
 * rather than falling back to "All Users".
 */
/** Matches the stroke weight of EditIcon / TrashIcon in `components/table/cells`. */
function ProductsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 7.5 12 3l9 4.5-9 4.5-9-4.5Z" />
      <path d="M3 7.5v9L12 21l9-4.5v-9M12 12v9" />
    </svg>
  );
}

function WalletIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M16 12h4M16 12a1.5 1.5 0 0 0 0 3h5v-3Z" />
    </svg>
  );
}

/** Affiliate — two people joined by a link. */
function AffiliateIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <path d="M17 8v6M14 11h6" />
    </svg>
  );
}

/** Disable — a circle with a slash, the universal "blocked" mark. */
function BanIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.6 5.6 12.8 12.8" />
    </svg>
  );
}

/** Activate — a check. */
function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/** Access link — a chain link. */
function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

/**
 * The one place the client mirrors the server's privilege guard on
 * `adminSetUserActive` — see AdminCrudService.assertOutranks. It only HIDES a
 * button that would 403; the server is still the authority.
 *
 * `me.roleKey` is the single primary-role key the dashboard user carries, so
 * the only rank fact we can check here is super-admin. The admin-scoped-vs-not
 * edge is left to the server's 403 (with its explanatory message).
 */
/** `developer` + `super-admin` — the top tier, mirrors authz/rank.ts on the server. */
const TOP_TIER_ROLE_KEYS = ["developer", "super-admin"];

function cannotToggle(row: AdminUserRow, meId?: string, meRoleKey?: string | null): boolean {
  if (meId && String(row.id) === String(meId)) return true;
  const targetIsTop = row.roles.some((r) => TOP_TIER_ROLE_KEYS.includes(r.key));
  const meIsTop = !!meRoleKey && TOP_TIER_ROLE_KEYS.includes(meRoleKey);
  if (targetIsTop && !meIsTop) return true;
  return false;
}

export function UsersView({
  merchants = false,
  operation = false,
}: {
  merchants?: boolean;
  operation?: boolean;
}) {
  const { t } = useI18n();
  const router = useAppRouter();
  const params = useSearchParams();
  const group = groupFor(merchants ? "merchants" : operation ? "operation" : params.get("group"));
  // The account manager whose merchants are listed in the pop-up.
  const [managing, setManaging] = React.useState<AdminUserRow | null>(null);
  const allTime = merchants && params.get("period") === "all";
  const me = useDashboardUser();

  const [roleOptions, setRoleOptions] = React.useState<FilterOption[]>([]);
  React.useEffect(() => {
    // Filter options load once, independently of the table. A failure here
    // must leave the list working with a poorer filter, never blank the page.
    fetchRoleOptions()
      .then((rs) =>
        setRoleOptions(rs.map((r) => ({ value: r.key, label: `${r.name} (${r.scope})` }))),
      )
      .catch(() => setRoleOptions([]));
  }, []);

  const [managerOptions, setManagerOptions] = React.useState<FilterOption[]>([]);
  React.useEffect(() => {
    fetchAccountManagers()
      .then((ms) => setManagerOptions(ms.map((m) => ({ value: m.id, label: m.label }))))
      .catch(() => setManagerOptions([]));
  }, []);

  // "Referred by" filter (affiliate): pick the referrer by name/handle. The
  // label cache lets the chip read a name for an id that arrived in the URL
  // (the Affiliate page's "View users" link) before the picker was ever opened.
  const referrerLabels = React.useRef(new Map<string, string>());
  const [labelVer, bumpLabels] = React.useReducer((n: number) => n + 1, 0);
  const userLabel = (u: AdminUserRow): string =>
    (u.firstName ? `${u.firstName} ${u.lastName ?? ""}`.trim() : u.username) +
    ` (#${u.id})`;
  const loadReferrers = React.useCallback(async (q: string) => {
    try {
      const page = await fetchUsers(
        new URLSearchParams({ search: q, perPage: "20" }),
      );
      return page.rows.map((u) => {
        const label = userLabel(u);
        referrerLabels.current.set(u.id, label);
        return { value: u.id, label };
      });
    } catch {
      return [];
    }
  }, []);
  // Operation: "which staff member owns these merchants?"
  const loadMerchantOptions = React.useCallback(async (q: string) => {
    try {
      const query = new URLSearchParams({ search: q, perPage: "20" });
      for (const k of MERCHANT_ROLE_KEYS) query.append("roleKeys", k);
      const page = await fetchUsers(query);
      return page.rows.map((u) => {
        const label = userLabel(u);
        referrerLabels.current.set(u.id, label);
        return { value: u.id, label };
      });
    } catch {
      return [];
    }
  }, []);
  const referredByParam = params.get("referredBy");
  React.useEffect(() => {
    if (!referredByParam || referrerLabels.current.has(referredByParam)) return;
    fetchUser(referredByParam)
      .then((u) => {
        referrerLabels.current.set(referredByParam, userLabel(u));
        bumpLabels();
      })
      .catch(() => undefined);
  }, [referredByParam]);

  const userColumns: Array<Column<MerchantRow>> = React.useMemo(
    () => [
      {
        key: "id",
        primary: true,
        sortable: true,
        label: t("col.id"),
        width: "5rem",
        render: (u) => <Num>{u.id}</Num>,
      },
      {
        key: "name",
        sortable: true,
        label: t("col.user"),
        render: (u) => {
          return (
            <span className="flex min-w-0 items-center gap-2">
              {/* Avatar with a generated-initials fallback for the (majority
                  of) users who never uploaded a picture — see Avatar.tsx. */}
              <Avatar
                src={u.avatar}
                firstName={u.firstName}
                lastName={u.lastName}
                username={u.username}
                size={28}
              />
              <TwoLine
                primary={
                  // The name is the obvious thing to click to open someone, so
                  // it is the link — the Profile row action exists for
                  // discoverability, not as the only way in.
                  <Link
                    href={`/users/${u.id}`}
                    className="hover:text-[var(--color-primary)] hover:underline"
                  >
                    {/* firstName is null for a viewer without users.viewPii —
                        the API omits it rather than the client hiding it. The
                        username is the non-PII identity that always renders. */}
                    {u.firstName ? `${u.firstName} ${u.lastName ?? ""}`.trim() : u.username}
                  </Link>
                }
                // Merchants always show the id with the handle.
                secondary={
                  merchants ? `#${u.id} @${u.username}` : u.firstName ? `@${u.username}` : undefined
                }
              />
            </span>
          );
        },
      },
      {
        key: "contact",
        sortable: true,
        label: t("col.contact"),
        secondary: true,
        render: (u) =>
          u.email ? (
            <span className="flex min-w-0 items-center gap-2">
              {/* Same flag that used to live in the User column — moved here
                  since it identifies the contact (email/phone), not the person. */}
              <CountryFlag code={u.countryCode} className="shrink-0 rounded-[2px] ring-1 ring-black/10 dark:ring-white/15" size={18} />
              <TwoLine
                primary={
                  <button
                    type="button"
                    className="text-xs"
                    title={u.email}
                    onClick={(e) => {
                      e.stopPropagation();
                      void navigator.clipboard.writeText(u.email!).then(
                        () => notify.success("Email copied"),
                        // Clipboard blocked — show the address so it can be copied by hand.
                        () => notify.info(u.email!),
                      );
                    }}
                  >
                    {u.email.length > 12 ? `${u.email.slice(0, 12)}…` : u.email}
                  </button>
                }
                secondary={
                  u.phone ? (
                    // wa.me wants digits only, no leading "+".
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
          ) : (
            <Pill title={t("cell.hidden")}>{t("cell.hidden")}</Pill>
          ),
      },
      {
        // Directly after Contact. Display-only — who the account manager of
        // this user is. "-" when nobody is assigned; the manager's name
        // otherwise (falls back to `#id` if that staff row was archived).
        key: "accountManager",
        sortable: true,
        label: t("col.accountManager"),
        secondary: true,
        render: (u) =>
          u.accountManagerId ? (
            <span className="text-xs">
              {u.accountManagerLabel ?? `#${u.accountManagerId}`}
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">-</span>
          ),
      },
      {
        key: "roles",
        sortable: true,
        label: t("col.roles"),
        render: (u) => (
          <span className="flex flex-col gap-1">
            <ChipRow
              items={u.roles.map((r) => ({
                key: r.id,
                title: r.name,
                node: <Pill tone={r.scope === "admin" ? "info" : "neutral"}>{r.name}</Pill>,
              }))}
            />
            {/* A user whose role list does not tell the whole story. Without
                this, an operator reads "Support" and misses the four extra
                permissions granted directly. */}
            {u.overrideCount > 0 && (
              <span className="text-[10px] text-warning">
                {t("cell.overrides", { n: u.overrideCount })}
              </span>
            )}
          </span>
        ),
      },
      {
        key: "status",
        sortable: true,
        label: t("col.status"),
        // A disabled account shows ONE thing — "disabled" — not its lifecycle
        // status stacked under a contradicting badge. `active` (the admin
        // kill-switch) wins the cell whenever it is off; the lifecycle
        // `status` is what shows the rest of the time.
        render: (u) =>
          u.active ? (
            <StatusPill status={u.status} />
          ) : (
            <Pill tone="danger">{t("users.access.disabled")}</Pill>
          ),
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.registered"),
        secondary: true,
        render: (u) => <DateCell iso={u.createdAt} />,
      },
    ],
    [t, merchants],
  );

  // Merchants: the shared User / Contact / Account Manager cells, then activity.
  const columns: Array<Column<MerchantRow>> = React.useMemo(() => {
    const shared = (key: string) => userColumns.find((c) => c.key === key)!;
    if (operation) {
      return [
        { ...shared("name"), primary: true },
        shared("contact"),
        {
          key: "merchants",
          sortable: true,
          label: t("col.merchants"),
          render: (u) =>
            u.managed === undefined ? (
              "—"
            ) : (
              <button
                type="button"
                disabled={u.managed === 0}
                onClick={() => setManaging(u)}
                title={t("users.managedOpen")}
                className="enabled:cursor-pointer enabled:hover:opacity-80"
              >
                <Pill tone={u.managed > 0 ? "info" : "neutral"}>
                  <span className="tabular-nums">{u.managed}</span> {t("col.merchants")}
                </Pill>
              </button>
            ),
        },
        shared("roles"),
        shared("status"),
        {
          ...shared("createdAt"),
          label: t("col.joined"),
          render: (u) => <RegisteredCell row={u} t={t} />,
        },
      ];
    }
    if (!merchants) return userColumns;
    const name = shared("name");
    return [
      { ...name, primary: true },
      shared("contact"),
      shared("accountManager"),
      {
        key: "orders48h",
        sortable: true,
        label: t(allTime ? "col.ordersAll" : "col.orders48h"),
        render: (u) =>
          allTime && u.stats ? <Num>{u.stats.orders}</Num> : <OrdersPaceCell stats={u.stats} t={t} />,
      },
      {
        key: "stats30d",
        sortable: true,
        label: t(allTime ? "col.statsAll" : "col.stats30d"),
        render: (u) => <RatesCell stats={u.stats} t={t} />,
      },
      { ...shared("status"), render: (u) => <MerchantStatusCell row={u} t={t} /> },
      { ...shared("createdAt"), render: (u) => <RegisteredCell row={u} t={t} /> },
    ];
  }, [merchants, operation, userColumns, allTime, t]);

  const allFilters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "handle, name, email, phone…" },
      {
        key: "roleKeys",
        label: t("col.roles"),
        kind: "tagselect",
        searchable: true,
        options: roleOptions,
      },
      {
        key: "status",
        label: t("col.status"),
        kind: "select",
        options: [
          // On Merchants, "active" splits by the last 48h of orders, matching
          // the Status column.
          ...(merchants
            ? [
                { value: "busy", label: "active" },
                { value: "idle", label: t("cell.idle") },
              ]
            : [{ value: "active", label: "active" }]),
          { value: "draft", label: "draft" },
          { value: "suspended", label: "suspended" },
          { value: "banned", label: "banned" },
        ],
      },
      // Unset = the recent windows (48h / 30d); "All time" switches them off.
      ...(merchants
        ? [
            {
              key: "period",
              label: t("filter.period"),
              kind: "select" as const,
              placeholder: t("filter.merchantWindows"),
              options: [{ value: "all", label: t("filter.allTime") }],
            },
          ]
        : []),
      {
        key: "active",
        label: t("col.access"),
        kind: "select",
        options: [
          { value: "true", label: t("users.access.enabled") },
          { value: "false", label: t("users.access.disabled") },
        ],
      },
      { key: "verified", label: "Email verified", kind: "bool" },
      { key: "countryCode", label: t("col.country"), kind: "select", searchable: true, options: COUNTRY_FILTER_OPTIONS },
      {
        key: "referredBy",
        label: "Referred by",
        kind: "asyncselect",
        loadOptions: loadReferrers,
        resolveLabel: (v) => referrerLabels.current.get(v),
        placeholder: "Referred by",
      },
      {
        key: "accountManagerId",
        label: t("col.accountManager"),
        kind: "select",
        searchable: true,
        options: managerOptions,
      },
    ],
    [t, merchants, roleOptions, managerOptions, loadReferrers, labelVer],
  );

  // Operation swaps the merchant-facing pickers for "owns these merchants".
  const filters: FilterDef[] = React.useMemo(() => {
    if (!operation) return allFilters;
    return [
      ...allFilters.filter((f) => f.key !== "referredBy" && f.key !== "accountManagerId"),
      {
        key: "managesIds",
        label: t("col.merchants"),
        kind: "asyncmultiselect",
        // A normal one-column field, not the multiselect's full-width row.
        inlineCell: true,
        loadOptions: loadMerchantOptions,
        resolveLabel: (v: string) => referrerLabels.current.get(v),
        placeholder: t("col.merchants"),
      },
    ];
  }, [operation, allFilters, loadMerchantOptions, t]);

  // Create and edit are ROUTES now, not dialogs — see `UserForm`. Only the
  // archive confirmation is still a dialog, and it stays one: it is a yes/no
  // about a cascade, not a form.
  const remove = useRowDialog<AdminUserRow>();
  const toggleAccess = useRowDialog<AdminUserRow>();

  // "Access link" row action — mint a 5-minute one-use login URL and put it on
  // the clipboard. Kept as a plain async helper (not a dialog): it is one
  // click, one toast.
  const copyAccessLink = React.useCallback(async (u: AdminUserRow) => {
    try {
      const url = await mintAccessLink(u.id);
      try {
        await navigator.clipboard.writeText(url);
        notify.success("Access link copied");
      } catch {
        // Clipboard blocked (insecure context / denied) — surface the URL.
        notify.info(url);
      }
    } catch (e) {
      notify.error(
        e instanceof Error ? e.message : "Could not create the access link.",
      );
    }
  }, []);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const bulkArchive = useBulkArchive<AdminUserRow>({
    entity: "user",
    permission: "users.manage",
    onDone: refresh,
  });

  // Account manager — bulk-only, mirrors Orders' Assign / Unassign pair.
  // "Assign" opens the picker dialog; "Unassign" clears in one call, no dialog.
  const [assignMgrFor, setAssignMgrFor] = React.useState<string[] | null>(null);
  const unassignManagers = React.useCallback(
    async (rows: AdminUserRow[]): Promise<void> => {
      try {
        const n = await assignAccountManager(
          rows.map((r) => r.id),
          null,
        );
        notify.success(t("users.assignMgrCleared", { n }));
        refresh();
      } catch (e) {
        notify.error((e as Error).message);
      }
    },
    [t, refresh],
  );
  const bulkActions: Array<BulkAction<AdminUserRow>> = [
    bulkArchive.action,
    {
      key: "assign-manager",
      label: t("users.assignManager"),
      permission: "users.assignManager",
      onSelect: (rows) => setAssignMgrFor(rows.map((r) => r.id)),
    },
    {
      key: "unassign-manager",
      label: t("users.unassignManager"),
      permission: "users.assignManager",
      onSelect: unassignManagers,
    },
  ];

  // The group pins roleKeys; the user's own role filter still applies on top.
  const load = React.useCallback(
    async (q: URLSearchParams) => {
      if (group) {
        q.delete("roleKeys");
        for (const k of group.roleKeys) q.append("roleKeys", k);
      }
      const page = await fetchUsers(q);
      if (operation) {
        const counts = await fetchManagedCounts(page.rows.map((r) => r.id)).catch(() => []);
        const byManager = new Map(counts.map((c) => [c.managerId, c.merchants]));
        return { ...page, rows: page.rows.map((r): MerchantRow => ({ ...r, managed: byManager.get(r.id) })) };
      }
      if (!merchants) return page;
      // Order numbers need `reports.view`; without them the list still works.
      const all = q.get("period") === "all";
      const stats = await fetchMerchantStats(page.rows.map((r) => r.id), all).catch(() => []);
      const byId = new Map(stats.map((s) => [s.merchantId, s]));
      return { ...page, rows: page.rows.map((r): MerchantRow => ({ ...r, stats: byId.get(r.id), allTime: all })) };
    },
    [group, merchants, operation],
  );

  return (
    <>
    <ManagedMerchantsModal
      key={managing?.id ?? "closed"}
      manager={managing}
      roleKeys={MERCHANT_ROLE_KEYS}
      onClose={() => setManaging(null)}
    />
    <DataTable<MerchantRow>
      singleLine
      defaultSort={merchants ? "orders48h" : undefined}
      title={t(group ? group.titleKey : "page.users")}
      exportKind="users"
      // The red "N new" pill beside the heading: self-service sign-ups in the
      // last 48h that this viewer has not acknowledged. Shown on every `?group=`
      // view of this page, because the counter is about the SECTION, not about
      // whichever department slice happens to be open.
      signalSection="user"
      columns={columns}
      filters={group ? filters.filter((f) => f.key !== "roleKeys") : filters}
      rowKey={(u) => u.id}
      load={load}
      refreshKey={refreshKey}
      bulkActions={bulkActions}
      headerActions={[
        {
          key: "create",
          label: "Add user",
          permission: "users.manage",
          onSelect: () => router.push("/users/create"),
        },
      ]}
      rowActions={[
        {
          // This merchant's numbers: the Reports page filtered to them.
          key: "analytics",
          label: t("act.analytics"),
          icon: <ChartIcon />,
          tone: "success",
          permission: "reports.view",
          hidden: () => !merchants,
          onSelect: (u) => router.push(`/reports?merchant=${u.id}`),
        },
        {
          key: "view",
          label: "View",
          icon: <EyeIcon />,
          tone: "success",
          // Merchants give its button to Analytics.
          menu: merchants,
          onSelect: (u) => router.push(`/users/${u.id}`),
          // `users.view` — the same grant that produced this row. An action
          // that opens a read-only page must not demand `users.manage`, or the
          // only way to LOOK at someone is to be able to change them.
          permission: "users.view",
        },
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary",
          menu: true,
          onSelect: (u) => router.push(`/users/${u.id}/edit`),
          permission: "users.manage",
        },
        {
          // The account kill-switch. Two actions, not one toggle, because a
          // RowAction label is static — `hidden` picks which one shows for a
          // given row.
          key: "disable",
          label: t("act.disable"),
          icon: <BanIcon />,
          tone: "danger",
          menu: true,
          onSelect: toggleAccess.show,
          permission: "users.setStatus",
          hidden: (u) =>
            !u.active || cannotToggle(u, me?.id, me?.roleKey),
        },
        {
          key: "activate",
          label: t("act.activate"),
          icon: <CheckIcon />,
          tone: "info",
          menu: true,
          onSelect: toggleAccess.show,
          permission: "users.setStatus",
          hidden: (u) =>
            u.active || cannotToggle(u, me?.id, me?.roleKey),
        },
        {
          key: "products",
          label: "Products",
          icon: <ProductsIcon />,
          tone: "success",
          menu: true,
          // Pre-filters the products list to this user's own listings — the
          // same `merchantId` filter the wholesale SKU picker already sends.
          onSelect: (u) => router.push(`/products?merchantId=${u.id}`),
          permission: "products.view",
          // Merchant-only — the same role-key set USER_GROUPS uses for the
          // "Merchants" sidebar entry, so the two can never drift apart.
          hidden: (u) => !u.roles.some((r) => MERCHANT_ROLE_KEYS.includes(r.key)),
        },
        {
          key: "wallet",
          label: "Wallet",
          icon: <WalletIcon />,
          tone: "warning",
          menu: true,
          // Opens this user's wallet — the three cards + their transaction
          // grid. `wallet.viewAll` is the staff grant that lets the server
          // serve a wallet that isn't the caller's own (031).
          onSelect: (u) => router.push(`/wallet?userId=${u.id}`),
          permission: "wallet.viewAll",
          // Merchant-only, same set as Products above.
          hidden: (u) => !u.roles.some((r) => MERCHANT_ROLE_KEYS.includes(r.key)),
        },
        {
          key: "affiliate",
          label: "Affiliate",
          icon: <AffiliateIcon />,
          tone: "success",
          menu: true,
          // Referral link + per-country commission for this user (099).
          onSelect: (u) => router.push(`/users/${u.id}/affiliate`),
          permission: "affiliate.manage",
        },
        {
          // "Access Link" — mint a 5-minute, single-use URL and drop it on the
          // clipboard. Opening it signs you in AS this account (no password /
          // 2FA). `users.accessLink` is super-admin + developer only, so this
          // row action is invisible to everyone else.
          key: "access-link",
          label: "Access link",
          icon: <LinkIcon />,
          tone: "info",
          menu: true,
          permission: "users.accessLink",
          // Server also refuses these; hide rather than 403 on click.
          hidden: (u) => !u.active || cannotToggle(u, me?.id, me?.roleKey),
          onSelect: (u) => void copyAccessLink(u),
        },
        {
          key: "delete",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger",
          // Archiving a user also archives their SELLER-OWNED products and
          // their private stock shares — the only cascade that crosses both
          // databases. The dialog shows that count before confirming.
          onSelect: remove.show,
          permission: "users.manage",
        },
      ]}
    />

      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="user"
        id={remove.row?.id ?? null}
        name={remove.row?.email ?? remove.row?.username}
        onDone={refresh}
      />

      {(() => {
        const row = toggleAccess.row;
        const disabling = row?.active === true;
        const name = row?.email ?? (row ? `@${row.username}` : "");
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
              await setUserActive(row.id, !row.active);
              refresh();
            }}
          />
        );
      })()}

      {bulkArchive.dialog}

      <AssignAccountManagerDialog
        key={`assign-mgr:${assignMgrFor?.join(",") ?? "none"}`}
        open={assignMgrFor !== null}
        userIds={assignMgrFor ?? []}
        onClose={() => setAssignMgrFor(null)}
        onDone={refresh}
      />
    </>
  );
}
