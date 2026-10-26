"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import { Num, Pill } from "@/components/table/cells";
import type { BulkAction, Column, FilterDef } from "@/components/table/types";
import { fetchArchive, type ArchiveBatchRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { restoreBatch } from "@/lib/api/admin-mutations";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { PurgeDialog } from "./PurgeDialog";
import { BulkRestoreDialog } from "./BulkRestoreDialog";
import { BulkPurgeDialog } from "./BulkPurgeDialog";

/**
 * The archivable sections, in sidebar order. One source for the "Section"
 * filter's options AND for the per-section child pages (`/archive?entity=<key>`)
 * — the toggler in lib/nav.ts links here, this pins the filter and titles the
 * page. Keys are the `EntityKey`s in backend/src/soft-delete/cascade-plan.ts.
 */
const SECTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "order", label: "Orders" },
  { value: "user", label: "Users" },
  { value: "product", label: "Products" },
  { value: "offer", label: "Country offers" },
  { value: "sku", label: "SKUs" },
  { value: "category", label: "Categories" },
  { value: "collection", label: "Collections" },
  { value: "banner", label: "Banners" },
  { value: "country", label: "Countries" },
  { value: "city", label: "Cities" },
  { value: "area", label: "Areas" },
  { value: "lane", label: "Shipping lanes" },
  { value: "integration", label: "Integrations" },
  { value: "role", label: "Roles" },
  { value: "permission", label: "Permissions" },
  { value: "serviceRequest", label: "Service requests" },
];

/**
 * Archive — everything deleted anywhere in the dashboard, and the way back.
 *
 * IT LISTS DELETE ACTIONS, NOT DELETED ROWS. That is the whole design.
 * Archiving a country takes down its offers, SKUs, lanes and fees; listing 341
 * tombstones would offer 341 restore buttons, 340 of which would produce a
 * child with no parent. One entry per action restores the exact set that action
 * removed — no more, and no less.
 *
 * "No less" is the part that is easy to get wrong: a product archived last week
 * for its own reasons carries a different batch id, so restoring the country
 * leaves it archived. See soft-delete/cascade-plan.ts.
 */
export default function ArchivePage() {
  const { t } = useI18n();
  const params = useSearchParams();
  const restore = useRowDialog<ArchiveBatchRow>();
  const purge = useRowDialog<ArchiveBatchRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  // Sidebar child pages pin the section via `?entity=`. When pinned, the loader
  // forces it and the "Section" filter is hidden (it would only let the user
  // navigate away from the page they clicked).
  const pinnedEntityRaw = params.get("entity");
  const pinned = SECTIONS.find((s) => s.value === pinnedEntityRaw) ?? null;

  // Bulk selection → dialog. `rows` is the ticked ArchiveBatchRow set from the
  // shared <DataTable> bulk bar.
  const [restoreRows, setRestoreRows] = React.useState<ArchiveBatchRow[] | null>(null);
  const [purgeRows, setPurgeRows] = React.useState<ArchiveBatchRow[] | null>(null);

  // Fold the pinned section into the query, exactly the way /orders folds
  // `?view=` — the API client already reads `entity` from the params it is given.
  const load = React.useCallback(
    (q: URLSearchParams) => {
      if (pinned) q.set("entity", pinned.value);
      return fetchArchive(q);
    },
    [pinned],
  );

  const bulkActions: Array<BulkAction<ArchiveBatchRow>> = React.useMemo(
    () => [
      {
        key: "restore",
        label: "Restore",
        tone: "default",
        // Same grant as the single-row Restore; both replay retired content.
        permission: "archive.restore",
        onSelect: (rows) => setRestoreRows(rows),
      },
      {
        key: "purge",
        label: "Delete forever",
        tone: "danger",
        permission: "archive.purge",
        onSelect: (rows) => setPurgeRows(rows),
      },
    ],
    [],
  );

  const columns: Array<Column<ArchiveBatchRow>> = React.useMemo(
    () => [
      {
        key: "root",
        primary: true,
        label: "Archived",
        render: (b) => (
          <span className="flex flex-col">
            <span className="font-medium">{b.rootLabel ?? `#${b.rootId}`}</span>
            <span className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
              {b.rootType}
            </span>
          </span>
        ),
      },
      {
        key: "contents",
        label: "Contents",
        render: (b) => (
          <span className="flex flex-wrap gap-1">
            {b.steps.length === 0 ? (
              <span className="text-xs text-[var(--text-muted)]">—</span>
            ) : (
              b.steps
                .slice()
                .sort((x, y) => y.count - x.count)
                .slice(0, 4)
                .map((s) => (
                  <Pill key={s.table} tone="neutral" title={s.table}>
                    {s.label} {s.count}
                  </Pill>
                ))
            )}
          </span>
        ),
      },
      {
        key: "totalRows",
        label: "Rows",
        align: "end",
        render: (b) => <Num>{b.totalRows}</Num>,
      },
      {
        key: "actor",
        label: "By",
        secondary: true,
        render: (b) => (
          <span className="text-xs">{b.actorName ?? "system"}</span>
        ),
      },
      {
        key: "createdAt",
        label: "When",
        secondary: true,
        render: (b) => (
          <span className="text-xs">{b.createdAt.slice(0, 16).replace("T", " ")}</span>
        ),
      },
      {
        key: "state",
        label: "State",
        // The batch row is KEPT after a restore AND after a purge rather than
        // deleted — "archived on the 3rd, destroyed on the 9th" is exactly what
        // an audit asks, and after a purge this row is the ONLY thing left that
        // can answer it.
        render: (b) =>
          b.purgedAt ? (
            <Pill tone="danger" title={`Deleted for good ${b.purgedAt.slice(0, 16)}`}>
              deleted
            </Pill>
          ) : b.restoredAt ? (
            <Pill tone="success" title={`Restored ${b.restoredAt.slice(0, 16)}`}>
              restored
            </Pill>
          ) : (
            <Pill tone="warning">archived</Pill>
          ),
      },
    ],
    [],
  );

  /**
   * `state` is the toggler, and it is a four-way select rather than a checkbox
   * because a batch now has three terminal states and "show me everything" is a
   * real question — this screen doubles as the deletion audit log.
   *
   * It defaults to `archived` in the API client: a list dominated by rows whose
   * every button is disabled is a list nobody can work from.
   */
  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "name…" },
      // Hidden on a pinned child page — the section is the page.
      ...(pinned
        ? []
        : [
            {
              key: "entity",
              label: "Section",
              kind: "select" as const,
              options: SECTIONS.map((s) => ({ value: s.value, label: s.label })),
            },
          ]),
      {
        key: "state",
        label: "State",
        kind: "select",
        options: [
          { value: "archived", label: "Archived — can be restored or destroyed" },
          { value: "restored", label: "Restored" },
          { value: "purged", label: "Deleted for good" },
          { value: "all", label: "Everything" },
        ],
      },
    ],
    [t, pinned],
  );

  return (
    <>
      <DataTable<ArchiveBatchRow>
        title={pinned ? `Archive · ${pinned.label}` : "Archive"}
        exportKind="archive"
        columns={columns}
        filters={filters}
        rowKey={(b) => b.id}
        load={load}
        refreshKey={refreshKey}
        emptyHint={
          pinned
            ? `Nothing archived in ${pinned.label}.`
            : "Nothing has been archived yet."
        }
        bulkActions={bulkActions}
        rowActions={[
          {
            key: "restore",
            label: "Restore",
            icon: <RestoreIcon />,
            tone: "success",
            onSelect: restore.show,
            // Restore is its own grant, deliberately NOT folded into the
            // per-section `.manage` permissions: it is the operation that can
            // silently republish retired content to the public storefront.
            permission: "archive.restore",
            // An already-restored batch has nothing left to replay, and a
            // purged one has nothing left at all.
            disabled: (b) => Boolean(b.restoredAt) || Boolean(b.purgedAt),
          },
          {
            key: "purge",
            label: "Delete forever",
            icon: <PurgeIcon />,
            tone: "danger",
            onSelect: purge.show,
            // A THIRD grant, not implied by `archive.restore`: undoing a delete
            // and making it permanent are opposite decisions, and being trusted
            // with the first does not imply the second.
            permission: "archive.purge",
            // Restored rows are live again and no longer belong to a batch;
            // purged ones are already gone.
            disabled: (b) => Boolean(b.restoredAt) || Boolean(b.purgedAt),
          },
        ]}
      />
      <RestoreDialog dialog={restore} onDone={refresh} />
      <PurgeDialog dialog={purge} onDone={refresh} />
      <BulkRestoreDialog
        open={restoreRows !== null}
        rows={restoreRows ?? []}
        onClose={() => setRestoreRows(null)}
        onDone={refresh}
      />
      <BulkPurgeDialog
        open={purgeRows !== null}
        rows={purgeRows ?? []}
        onClose={() => setPurgeRows(null)}
        onDone={refresh}
      />
    </>
  );
}

function PurgeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
      <path d="m10 11 4 6M14 11l-4 6" />
    </svg>
  );
}

function RestoreIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </svg>
  );
}

function RestoreDialog({
  dialog,
  onDone,
}: {
  dialog: ReturnType<typeof useRowDialog<ArchiveBatchRow>>;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const row = dialog.row;
  const [busy, setBusy] = React.useState(false);
  const [drift, setDrift] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (dialog.open) {
      setBusy(false);
      setDrift([]);
    }
  }, [dialog.open]);

  const run = async (): Promise<void> => {
    if (!row) return;
    setBusy(true);
    try {
      const res = await restoreBatch(row.id);
      if (res.drift.length > 0) {
        // Restored, but not everything the batch claimed. Shown rather than
        // swallowed — it means something else touched those rows in between,
        // which is worth knowing about even though the restore succeeded.
        setDrift(res.drift);
        setBusy(false);
        onDone();
        return;
      }
      notify.success(`${row.totalRows} record(s) restored`);
      onDone();
      dialog.close();
    } catch (e) {
      // The dialog stays open holding the record list; the reason goes to a
      // toast, like every other failed mutation in the app.
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };

  const steps = (row?.steps ?? []).slice().sort((a, b) => b.count - a.count);

  return (
    <Modal
      open={dialog.open}
      onClose={dialog.close}
      busy={busy}
      title={`Restore ${row?.rootLabel ?? ""}`.trim()}
      description={row?.rootType}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={dialog.close} disabled={busy}>
            {drift.length ? "Close" : t("common.cancel")}
          </Button>
          {drift.length === 0 && (
            <Button size="sm" onClick={() => void run()} disabled={busy}>
              {busy && <Spinner />}
              Restore {row?.totalRows ?? 0} record(s)
            </Button>
          )}
        </>
      }
    >
      {drift.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-[var(--text-body)]">
            Restored, but some records did not match what was archived:
          </p>
          <ul className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-warning">
            {drift.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-[var(--text-body)]">
            This brings back exactly the {row?.totalRows ?? 0} record
            {row?.totalRows === 1 ? "" : "s"} this delete removed. Records
            archived by any other action are not affected.
          </p>
          {steps.length > 0 && (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
              {steps.map((s) => (
                <li
                  key={s.table}
                  className="flex items-center justify-between px-3 py-1.5 text-xs"
                >
                  <span className="text-[var(--text-body)]">{s.label}</span>
                  <span className="font-semibold tabular-nums">{s.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

    </Modal>
  );
}
