"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import {
  ChipRow,
  DateCell,
  EditIcon,
  Num,
  Pill,
  TrashIcon,
  TwoLine,
} from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchRoles, type AdminRoleRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRowDialog } from "@/components/table/useRowDialog";
import { deleteRole } from "@/lib/api/admin-mutations";

/**
 * Roles.
 *
 * `userCount` counts MEMBERSHIPS (user_roles), not "users whose primary role is
 * this" — with multi-role those differ, and the membership number is the one
 * that answers "who does editing this affect".
 *
 * `permissionGroups` is the addition worth having: a count tells you a role has
 * 34 permissions, the section chips tell you it can reach Orders, Wallet and
 * Users — which is the fact someone is actually checking for.
 */
export default function RolesPage() {
  const { t } = useI18n();
  const del = useRowDialog<AdminRoleRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);

  const columns: Array<Column<AdminRoleRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.role"),
        render: (r) => (
          <span className="flex items-center gap-2">
            <TwoLine primary={r.name} secondary={r.key} />
            {/* System roles cannot be deleted. Marking them here means the
                disabled Delete button has a visible reason. */}
            {r.isSystem && <Pill tone="info">{t("cell.system")}</Pill>}
          </span>
        ),
      },
      {
        key: "scope",
        sortable: true,
        label: t("col.scope"),
        render: (r) => (
          <Pill tone={r.scope === "admin" ? "info" : "neutral"}>{r.scope}</Pill>
        ),
      },
      {
        key: "users",
        sortable: true,
        label: t("col.users"),
        align: "end",
        render: (r) => <Num>{r.userCount}</Num>,
      },
      {
        key: "permissions",
        sortable: true,
        label: t("col.permissions"),
        align: "end",
        render: (r) => <Num>{r.permissionCount}</Num>,
      },
      {
        key: "sections",
        label: t("col.sections"),
        secondary: true,
        render: (r) => (
          <ChipRow
            max={4}
            items={r.permissionGroups.map((g) => ({
              key: g,
              title: g,
              node: <Pill>{g}</Pill>,
            }))}
          />
        ),
      },
      {
        key: "description",
        label: t("col.description"),
        secondary: true,
        render: (r) => (
          <span className="line-clamp-1 text-xs text-[var(--text-body)]">
            {r.description ?? "—"}
          </span>
        ),
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.created"),
        secondary: true,
        render: (r) => <DateCell iso={r.createdAt} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "name, key…" },
      {
        key: "scope",
        label: t("col.scope"),
        kind: "select",
        options: [
          { value: "admin", label: "admin" },
          { value: "user", label: "merchant" },
        ],
      },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AdminRoleRow>
      title={t("page.roles")}
      exportKind="roles"
      columns={columns}
      filters={filters}
      rowKey={(r) => r.id}
      load={fetchRoles}
      rowActions={[
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          onSelect: () => undefined,
          permission: "roles.manage",
        },
        {
          key: "delete",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger",
          // A system role, or one still held by someone, is not deletable. The
          // API refuses either way; disabling here means the user is told
          // before the click rather than after it.
          disabled: (r) => r.isSystem || r.userCount > 0,
          onSelect: del.show,
          permission: "roles.manage",
        },
      ]}
      refreshKey={refreshKey}
      />
      {/* No fetch before this opens — the name and the user count it shows are
          already on the row. The wait belongs after Confirm, not before it. */}
      <ConfirmDialog
        open={del.open}
        onClose={del.close}
        onConfirm={async () => {
          await deleteRole(del.row!.id);
          setRefreshKey((k) => k + 1);
        }}
        title={t("confirm.deleteTitle")}
        body={
          del.row
            ? `"${del.row.name}" — ${t("confirm.deleteBody")}`
            : t("confirm.deleteBody")
        }
        t={t}
      />
    </>
  );
}
