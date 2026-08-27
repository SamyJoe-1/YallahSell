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
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { RoleFormDialog } from "./RoleFormDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";

/** A lock — the row action that opens the permission matrix, warning-toned:
 *  editing what a role can DO is a bigger blast radius than fixing its name. */
function PermissionsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4.5" y="10.5" width="15" height="10" rx="1.5" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </svg>
  );
}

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
  const router = useAppRouter();
  const del = useRowDialog<AdminRoleRow>();
  const create = useDialog();
  const edit = useRowDialog<AdminRoleRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const bulkArchive = useBulkArchive<AdminRoleRow>({
    entity: "role",
    permission: "roles.manage",
    onDone: () => setRefreshKey((k) => k + 1),
  });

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
      headerActions={[
        {
          key: "create",
          label: "Add role",
          permission: "roles.manage",
          onSelect: create.show,
        },
      ]}
      rowActions={[
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary",
          onSelect: edit.show,
          permission: "roles.manage",
        },
        {
          key: "permissions",
          label: "Permissions",
          icon: <PermissionsIcon />,
          tone: "warning",
          onSelect: (r) => router.push(`/roles/${r.id}/permissions`),
          permission: "roles.manage",
        },
        {
          key: "delete",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger",
          // A SYSTEM role is never archivable — archiving super-admin locks
          // everyone out of the screen they would use to un-archive it, and the
          // API refuses it too.
          //
          // A role with members IS archivable now, unlike before. Nothing is
          // hard-deleted, so `user_roles` survives untouched and restoring the
          // role returns it with every member intact. That is the "deleted a
          // role with 100 users and the app fell over" case, designed out.
          disabled: (r) => r.isSystem,
          onSelect: del.show,
          permission: "roles.manage",
        },
      ]}
      refreshKey={refreshKey}
      bulkActions={[bulkArchive.action]}
      />
      <RoleFormDialog
        open={create.open}
        row={null}
        onClose={create.close}
        onSaved={() => setRefreshKey((k) => k + 1)}
      />
      <RoleFormDialog
        open={edit.open}
        row={edit.row}
        onClose={edit.close}
        onSaved={() => setRefreshKey((k) => k + 1)}
      />
      <ArchiveDialog
        open={del.open}
        onClose={del.close}
        entity="role"
        id={del.row?.id ?? null}
        name={del.row?.name}
        onDone={() => setRefreshKey((k) => k + 1)}
      />
      {bulkArchive.dialog}
    </>
  );
}
