"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, EyeIcon, FlagCell, Num, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchAdminCities, type AdminCityRow } from "@/lib/api/admin";
import { fetchAllCountryPicks, type CountryPick } from "@/lib/api/geo";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { CityFormDialog } from "./CityFormDialog";

/**
 * Cities — the Countries page's twin, one level down.
 *
 * Same dialog-shaped create/edit, same archive flow. The country filter lives
 * in the URL (`?countryId=`), which is how the Countries page's "Cities" button
 * lands here already scoped. Viewing needs `cities.view`; every write is gated
 * by `cities.create` / `.edit` / `.delete` (Supervisor and above) on the server and hidden here.
 */
export default function CitiesPage() {
  const { t, locale } = useI18n();
  const router = useAppRouter();
  const params = useSearchParams();
  const create = useDialog();
  const edit = useRowDialog<AdminCityRow>();
  const remove = useRowDialog<AdminCityRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const [countries, setCountries] = React.useState<CountryPick[]>([]);
  const bulkArchive = useBulkArchive<AdminCityRow>({
    entity: "city",
    permission: "cities.delete",
    onDone: refresh,
  });

  React.useEffect(() => {
    let live = true;
    fetchAllCountryPicks()
      .then((c) => live && setCountries(c))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const columns: Array<Column<AdminCityRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.city"),
        render: (c) => (
          <span className="flex flex-col">
            <span className="font-medium">{c.nameEn}</span>
            <span className="text-xs text-[var(--text-muted)]" dir="rtl">{c.nameAr}</span>
          </span>
        ),
      },
      {
        key: "country",
        sortable: true,
        label: t("col.country"),
        render: (c) => (
          <span className="flex items-center gap-2">
            <FlagCell code={c.countryCode} src={c.flagSvg} name={c.countryName} />
            <span>{c.countryName}</span>
          </span>
        ),
      },
      {
        key: "areas",
        label: t("col.areas"),
        align: "end",
        render: (c) => <Num>{c.areasCount}</Num>,
      },
      {
        key: "active",
        sortable: true,
        label: t("col.active"),
        render: (c) => <StatusPill status={c.active ? "active" : "inactive"} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "city name…" },
      {
        key: "countryId",
        label: t("col.country"),
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({
          value: String(c.id),
          label: locale === "ar" ? c.nameAr : c.nameEn,
        })),
      },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t, locale, countries],
  );

  return (
    <>
      <DataTable<AdminCityRow>
        title={t("page.cities")}
        columns={columns}
        filters={filters}
        rowKey={(c) => c.id}
        load={fetchAdminCities}
        showDate={false}
        refreshKey={refreshKey}
        bulkActions={[bulkArchive.action]}
        headerActions={[
          {
            key: "create",
            label: "Add city",
            permission: "cities.create",
            onSelect: create.show,
          },
        ]}
        rowActions={[
          {
            key: "areas",
            label: t("nav.areas"),
            icon: <EyeIcon />,
            tone: "success",
            onSelect: (c) => router.push(`/areas?cityId=${c.id}&countryId=${c.countryId}`),
            permission: "areas.view",
          },
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: edit.show,
            permission: "cities.edit",
          },
          {
            key: "delete",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: remove.show,
            permission: "cities.delete",
          },
        ]}
      />

      <CityFormDialog
        open={create.open}
        row={null}
        defaultCountryId={params.get("countryId") ?? undefined}
        onClose={create.close}
        onSaved={refresh}
      />
      <CityFormDialog open={edit.open} row={edit.row} onClose={edit.close} onSaved={refresh} />
      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="city"
        id={remove.row ? String(remove.row.id) : null}
        name={remove.row?.nameEn}
        onDone={refresh}
      />
      {bulkArchive.dialog}
    </>
  );
}
