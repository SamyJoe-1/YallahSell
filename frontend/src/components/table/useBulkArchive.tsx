"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { BulkArchiveDialog } from "@/components/form/BulkArchiveDialog";
import type { BulkAction } from "./types";

/**
 * Wire a section's list into the shared bulk-archive flow in two lines.
 *
 *   const bulk = useBulkArchive<AdminUserRow>({
 *     entity: "user", permission: "users.manage", onDone: refresh,
 *   });
 *   <DataTable bulkActions={[bulk.action]} … />
 *   {bulk.dialog}
 *
 * The only things that differ between sections are `entity` and `permission`
 * (and, rarely, `label` / `getId`). Everything visible — the toolbar item, the
 * confirm dialog, the one-batch archive, the toast — is shared.
 */
export interface UseBulkArchiveOptions<Row> {
  /** EntityKey — the same value the row's Delete action passes to ArchiveDialog. */
  entity: string;
  /** The `.manage`/`.delete` grant that owns this entity. */
  permission: string;
  /** Refetch the table (and drop the selection) after a successful archive. */
  onDone: () => void;
  /** Row → id. Defaults to `String(row.id)`. */
  getId?: (row: Row) => string;
  /** Override the toolbar label. Defaults to "Archive". */
  label?: string;
  icon?: React.ReactNode;
}

export interface UseBulkArchiveResult<Row> {
  action: BulkAction<Row>;
  dialog: React.ReactNode;
}

export function useBulkArchive<Row>({
  entity,
  permission,
  onDone,
  getId,
  label,
  icon,
}: UseBulkArchiveOptions<Row>): UseBulkArchiveResult<Row> {
  const { t } = useI18n();
  const [ids, setIds] = React.useState<string[] | null>(null);
  const idOf = getId ?? ((r: Row) => String((r as { id: unknown }).id));

  const action: BulkAction<Row> = {
    key: "archive",
    label: label ?? t("bulk.archive"),
    tone: "danger",
    icon,
    permission,
    onSelect: (rows) => setIds(rows.map(idOf)),
  };

  const dialog = (
    <BulkArchiveDialog
      open={ids !== null}
      entity={entity}
      ids={ids ?? []}
      onClose={() => setIds(null)}
      onDone={() => {
        setIds(null);
        onDone();
      }}
    />
  );

  return { action, dialog };
}
