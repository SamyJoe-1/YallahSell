"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import {
  ChipRow,
  DateCell,
  FlagCell,
  Num,
  Pill,
  StatusPill,
  TwoLine,
} from "@/components/table/cells";
import type { Column, FilterDef, FilterOption } from "@/components/table/types";
import { fetchRoleOptions, fetchUsers, type AdminUserRow } from "@/lib/api/admin";
import { groupFor } from "@/lib/dashboard/user-groups";
import { useI18n } from "@/lib/i18n";
import { EditIcon, TrashIcon } from "@/components/table/cells";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { UserFormDialog } from "./UserFormDialog";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/**
 * ONE page serves All Users, Merchants, Operations and Finance.
 *
 * The sidebar entries differ only in `?group=`, which resolves through
 * USER_GROUPS to a set of role KEYS. Four near-identical page files would be
 * four places to fix the next column change; the sidebar highlighting still
 * works because it matches on the query string, so "Finance" stays active
 * rather than falling back to "All Users".
 */
/** Matches the stroke weight of EditIcon / TrashIcon in `components/table/cells`. */
function ProfileIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

export default function UsersPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const params = useSearchParams();
  const group = groupFor(params.get("group"));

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

  const columns: Array<Column<AdminUserRow>> = React.useMemo(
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
        render: (u) => (
          <TwoLine
            primary={
              // The name is the obvious thing to click to open someone, so it
              // is the link — the Profile row action exists for discoverability,
              // not as the only way in.
              <Link
                href={`/users/${u.id}`}
                className="hover:text-[var(--color-primary)] hover:underline"
              >
                {/* firstName is null for a viewer without users.viewPii — the
                    API omits it rather than the client hiding it. The username
                    is the non-PII identity that always renders. */}
                {u.firstName ? `${u.firstName} ${u.lastName ?? ""}`.trim() : u.username}
              </Link>
            }
            secondary={u.firstName ? `@${u.username}` : undefined}
          />
        ),
      },
      {
        key: "contact",
        sortable: true,
        label: t("col.contact"),
        secondary: true,
        render: (u) =>
          u.email ? (
            <TwoLine primary={<span className="text-xs">{u.email}</span>} secondary={u.phone ?? undefined} />
          ) : (
            <Pill title={t("cell.hidden")}>{t("cell.hidden")}</Pill>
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
        render: (u) => <StatusPill status={u.status} />,
      },
      {
        key: "country",
        sortable: true,
        label: t("col.country"),
        secondary: true,
        render: (u) => (u.countryCode ? <FlagCell code={u.countryCode} /> : <span>—</span>),
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.registered"),
        secondary: true,
        render: (u) => <DateCell iso={u.createdAt} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "handle, name, email, phone…" },
      {
        key: "roleKeys",
        label: t("col.roles"),
        kind: "multiselect",
        searchable: true,
        options: roleOptions,
      },
      {
        key: "status",
        label: t("col.status"),
        kind: "select",
        options: [
          { value: "active", label: "active" },
          { value: "draft", label: "draft" },
          { value: "suspended", label: "suspended" },
          { value: "banned", label: "banned" },
        ],
      },
      { key: "verified", label: "Email verified", kind: "bool" },
      { key: "countryCode", label: t("col.country"), kind: "select", searchable: true, options: [] },
    ],
    [t, roleOptions],
  );

  const create = useDialog();
  const edit = useRowDialog<AdminUserRow>();
  const remove = useRowDialog<AdminUserRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  // The group pins roleKeys; the user's own role filter still applies on top.
  const load = React.useCallback(
    (q: URLSearchParams) => {
      if (group) {
        q.delete("roleKeys");
        for (const k of group.roleKeys) q.append("roleKeys", k);
      }
      return fetchUsers(q);
    },
    [group],
  );

  return (
    <>
    <DataTable<AdminUserRow>
      title={t(group ? group.titleKey : "page.users")}
      exportKind="users"
      columns={columns}
      filters={group ? filters.filter((f) => f.key !== "roleKeys") : filters}
      rowKey={(u) => u.id}
      load={load}
      refreshKey={refreshKey}
      headerActions={[
        {
          key: "create",
          label: "Add user",
          permission: "users.manage",
          onSelect: create.show,
        },
      ]}
      rowActions={[
        {
          key: "profile",
          label: "Profile",
          icon: <ProfileIcon />,
          tone: "default",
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
          onSelect: edit.show,
          permission: "users.manage",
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

      <UserFormDialog
        open={create.open}
        row={null}
        onClose={create.close}
        onSaved={refresh}
      />
      <UserFormDialog
        open={edit.open}
        row={edit.row}
        onClose={edit.close}
        onSaved={refresh}
      />
      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="user"
        id={remove.row?.id ?? null}
        name={remove.row?.email ?? remove.row?.username}
        onDone={refresh}
      />
    </>
  );
}
