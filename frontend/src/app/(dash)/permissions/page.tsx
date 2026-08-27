"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, Num, Pill, TrashIcon, TwoLine } from "@/components/table/cells";
import type { Column, FilterDef, FilterOption } from "@/components/table/types";
import {
  fetchPermissionGroups,
  fetchPermissions,
  type AdminPermissionRow,
} from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { PermissionFormDialog } from "./PermissionFormDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/**
 * Permissions.
 *
 * You asked what was missing from "just list them". These three columns:
 *
 *   roleCount   how many roles grant it — the blast radius of editing it.
 *   allowCount  users granted it DIRECTLY, outside any role. A high number
 *               means a role is missing: the same exception is being made
 *               over and over by hand.
 *   denyCount   users it is revoked from. A high number means a role grants it
 *               too widely and is being patched per-user.
 *
 * Allow and deny are counted separately for that reason — a single "overrides"
 * total would average away the exact signal worth reading, since the two mean
 * opposite things about the role model.
 */
export default function PermissionsPage() {
  const { t } = useI18n();
  const del = useRowDialog<AdminPermissionRow>();
  const create = useDialog();
  const edit = useRowDialog<AdminPermissionRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const bulkArchive = useBulkArchive<AdminPermissionRow>({
    entity: "permission",
    permission: "permissions.manage",
    onDone: () => setRefreshKey((k) => k + 1),
  });
  const [groups, setGroups] = React.useState<FilterOption[]>([]);

  React.useEffect(() => {
    fetchPermissionGroups()
      .then((gs) => setGroups(gs.map((g) => ({ value: g, label: g }))))
      .catch(() => setGroups([]));
  }, []);

  const columns: Array<Column<AdminPermissionRow>> = React.useMemo(
    () => [
      {
        key: "key",
        primary: true,
        sortable: true,
        label: t("col.permission"),
        render: (p) => (
          <span className="flex items-center gap-2">
            <TwoLine
              primary={<code className="font-mono text-xs">{p.key}</code>}
              secondary={p.description ?? undefined}
            />
            {p.orphaned && <Pill tone="neutral">{t("cell.unused")}</Pill>}
          </span>
        ),
      },
      {
        key: "group",
        sortable: true,
        label: t("col.section"),
        render: (p) => <Pill tone="info">{p.group}</Pill>,
      },
      {
        key: "roles",
        sortable: true,
        label: t("col.role"),
        align: "end",
        render: (p) =>
          p.roleCount > 0 ? <Num>{p.roleCount}</Num> : <Pill tone="warning">0</Pill>,
      },
      {
        key: "usage",
        sortable: true,
        label: t("col.usage"),
        align: "end",
        render: (p) => (
          <span className="inline-flex gap-1">
            {p.allowCount > 0 && (
              <Pill tone="success" title="direct allows">
                +{p.allowCount}
              </Pill>
            )}
            {p.denyCount > 0 && (
              <Pill tone="danger" title="direct denies">
                −{p.denyCount}
              </Pill>
            )}
            {p.allowCount === 0 && p.denyCount === 0 && (
              <span className="text-xs text-[var(--text-body)]">—</span>
            )}
          </span>
        ),
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "key, description…" },
      {
        key: "group",
        label: t("col.section"),
        kind: "select",
        searchable: true,
        options: groups,
      },
    ],
    [t, groups],
  );

  return (
    <>
      <DataTable<AdminPermissionRow>
      title={t("page.permissions")}
      exportKind="permissions"
      columns={columns}
      filters={filters}
      rowKey={(p) => p.id}
      load={fetchPermissions}
      headerActions={[
        {
          key: "create",
          label: "Add permission",
          permission: "permissions.manage",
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
          permission: "permissions.manage",
        },
        {
          key: "delete",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger",
          // Archivable whether or not it is referenced: nothing is
          // hard-deleted, so `role_permissions` rows survive and a restore
          // returns the permission with every grant it had. `orphaned` is now
          // information for the reader, not a gate.
          //
          // Archiving DOES revoke it everywhere immediately — AuthzService
          // filters archived permissions out of the effective set — which is
          // the point of being able to archive one at all.
          onSelect: del.show,
          permission: "permissions.manage",
        },
      ]}
      refreshKey={refreshKey}
      bulkActions={[bulkArchive.action]}
      />
      <PermissionFormDialog
        open={create.open}
        row={null}
        onClose={create.close}
        onSaved={() => setRefreshKey((k) => k + 1)}
      />
      <PermissionFormDialog
        open={edit.open}
        row={edit.row}
        onClose={edit.close}
        onSaved={() => setRefreshKey((k) => k + 1)}
      />
      <ArchiveDialog
        open={del.open}
        onClose={del.close}
        entity="permission"
        id={del.row?.id ?? null}
        name={del.row?.key}
        onDone={() => setRefreshKey((k) => k + 1)}
      />
      {bulkArchive.dialog}
    </>
  );
}
