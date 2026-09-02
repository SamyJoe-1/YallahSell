"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, Num, Pill, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchBanners, type AdminBannerRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { ImageZoom } from "@/components/ui/ImageZoom";

/**
 * Hero banners.
 *
 * The one thing this screen must make obvious, and the reason `live` is a
 * server-computed column rather than a UI expression: a banner can be ACTIVE
 * and still not showing, because it sits outside its date window. Without that
 * distinction "it's active but I can't see it on the site" is a bug report
 * every time, and the answer is always the schedule.
 */
export default function BannersPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const remove = useRowDialog<AdminBannerRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const bulkArchive = useBulkArchive<AdminBannerRow>({
    entity: "banner",
    permission: "banners.manage",
    onDone: refresh,
  });

  const columns: Array<Column<AdminBannerRow>> = React.useMemo(
    () => [
      {
        key: "banner",
        primary: true,
        label: "Banner",
        render: (b) => (
          <span className="flex items-center gap-2">
            {b.imageEn ? (
              <ImageZoom
                src={b.imageEn}
                alt={b.altEn ?? `Banner ${b.id}`}
                className="h-8 w-14 rounded object-cover"
              />
            ) : (
              <span className="grid h-8 w-14 place-items-center rounded bg-[var(--surface-2)] text-[10px] text-[var(--text-muted)]">
                no art
              </span>
            )}
            <span className="font-medium">{b.altEn ?? `Banner ${b.id}`}</span>
          </span>
        ),
      },
      {
        key: "href",
        label: "Link",
        secondary: true,
        render: (b) =>
          b.href ? (
            <span className="flex items-center gap-1 text-xs">
              <Num>{b.href}</Num>
              {b.isExternal && <Pill tone="info">ext</Pill>}
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">—</span>
          ),
      },
      {
        key: "window",
        label: "Schedule",
        secondary: true,
        render: (b) =>
          b.startsAt || b.endsAt ? (
            <span className="text-xs">
              {b.startsAt?.slice(0, 10) ?? "…"} → {b.endsAt?.slice(0, 10) ?? "…"}
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">always</span>
          ),
      },
      {
        key: "sortOrder",
        label: "Order",
        align: "end",
        secondary: true,
        render: (b) => <Num>{b.sortOrder}</Num>,
      },
      {
        key: "live",
        label: "Showing",
        // Two separate facts in one cell: the toggle, and whether the schedule
        // currently lets it through.
        render: (b) =>
          b.live ? (
            <StatusPill status="active" />
          ) : b.active ? (
            <Pill tone="warning" title="Active, but outside its date window">
              scheduled
            </Pill>
          ) : (
            <StatusPill status="inactive" />
          ),
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "alt text, link…" },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AdminBannerRow>
        title="Banners"
        exportKind="banners"
        columns={columns}
        filters={filters}
        rowKey={(b) => b.id}
        load={fetchBanners}
        showDate={false}
        refreshKey={refreshKey}
      bulkActions={[bulkArchive.action]}
        headerActions={[
          {
            key: "create",
            label: "Add banner",
            permission: "banners.manage",
            onSelect: () => router.push("/banners/create"),
          },
        ]}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: (b) => router.push(`/banners/${b.id}/edit`),
            permission: "banners.manage",
          },
          {
            key: "delete",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: remove.show,
            permission: "banners.manage",
          },
        ]}
      />

      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="banner"
        id={remove.row?.id ?? null}
        name={remove.row?.altEn ?? `Banner ${remove.row?.id ?? ""}`}
        onDone={refresh}
      />
      {bulkArchive.dialog}
    </>
  );
}
