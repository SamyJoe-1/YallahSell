"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, Num, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchCollections, type AdminCollectionRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { ImageZoom } from "@/components/ui/ImageZoom";

/**
 * Collections — editorial grouping, orthogonal to Category.
 *
 * A product belongs to exactly ONE category (taxonomy) but to any number of
 * collections (merchandising). That is why this is a separate section rather
 * than a flag on Categories.
 *
 * Create and edit are ROUTES (`/collections/create`, `/collections/[id]/edit`),
 * not dialogs — see `CollectionForm`. Only the archive confirmation is still a
 * dialog, and it stays one: it is a yes/no about a cascade, not a form.
 *
 * `showDate={false}`: the table has no `created_at`, and an inert date filter
 * is worse than a missing one because someone will use it to explain a result.
 */
export default function CollectionsPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const remove = useRowDialog<AdminCollectionRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const bulkArchive = useBulkArchive<AdminCollectionRow>({
    entity: "collection",
    permission: "collections.manage",
    onDone: refresh,
  });

  const columns: Array<Column<AdminCollectionRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: "Name",
        render: (c) => (
          <span className="flex items-center gap-2">
            {c.image ? (
              <ImageZoom src={c.image} alt={c.nameEn} className="h-7 w-7 rounded object-cover" />
            ) : (
              <span className="grid h-7 w-7 place-items-center rounded bg-[var(--surface-2)] text-xs">
                —
              </span>
            )}
            <span className="font-medium">{c.nameEn}</span>
          </span>
        ),
      },
      { key: "slug", label: "Slug", render: (c) => <Num>{c.slug}</Num>, secondary: true },
      {
        key: "products",
        label: t("col.products"),
        sortable: true,
        align: "end",
        render: (c) => <Num>{c.productsCount}</Num>,
      },
      {
        key: "sortOrder",
        label: "Order",
        sortable: true,
        align: "end",
        secondary: true,
        render: (c) => <Num>{c.sortOrder}</Num>,
      },
      {
        key: "active",
        label: t("col.active"),
        sortable: true,
        render: (c) => <StatusPill status={c.active ? "active" : "inactive"} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "name, slug…" },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AdminCollectionRow>
        title="Collections"
        exportKind="collections"
        columns={columns}
        filters={filters}
        rowKey={(c) => c.id}
        load={fetchCollections}
        showDate={false}
        refreshKey={refreshKey}
      bulkActions={[bulkArchive.action]}
        headerActions={[
          {
            key: "create",
            label: "Add collection",
            permission: "collections.manage",
            onSelect: () => router.push("/collections/create"),
          },
        ]}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: (c) => router.push(`/collections/${c.id}/edit`),
            permission: "collections.manage",
          },
          {
            key: "delete",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: remove.show,
            permission: "collections.manage",
          },
        ]}
      />

      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="collection"
        id={remove.row?.id ?? null}
        name={remove.row?.nameEn}
        onDone={refresh}
      />
      {bulkArchive.dialog}
    </>
  );
}
