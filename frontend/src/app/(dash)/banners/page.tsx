"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, Num, Pill, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchBanners, type AdminBannerRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { NumberField, SwitchField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { saveBanner } from "@/lib/api/admin-mutations";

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
  const create = useDialog();
  const edit = useRowDialog<AdminBannerRow>();
  const remove = useRowDialog<AdminBannerRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  const columns: Array<Column<AdminBannerRow>> = React.useMemo(
    () => [
      {
        key: "banner",
        primary: true,
        label: "Banner",
        render: (b) => (
          <span className="flex items-center gap-2">
            {b.imageEn ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.imageEn} alt="" className="h-8 w-14 rounded object-cover" />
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
        headerActions={[
          {
            key: "create",
            label: "Add banner",
            permission: "banners.manage",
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

      <BannerFormDialog open={create.open} row={null} onClose={create.close} onSaved={refresh} />
      <BannerFormDialog open={edit.open} row={edit.row} onClose={edit.close} onSaved={refresh} />
      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="banner"
        id={remove.row?.id ?? null}
        name={remove.row?.altEn ?? `Banner ${remove.row?.id ?? ""}`}
        onDone={refresh}
      />
    </>
  );
}

const LOCALES = [
  { key: "En" as const, label: "English" },
  { key: "Ar" as const, label: "Arabic" },
  { key: "Ru" as const, label: "Russian" },
];

function BannerFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminBannerRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  // Nine media slots and three alt texts. Held as one flat record keyed exactly
  // like the API fields, so the submit is a spread instead of twelve lines that
  // can each be mistyped.
  const [f, setF] = React.useState<Record<string, string>>({});
  const [isExternal, setIsExternal] = React.useState(false);
  const [active, setActive] = React.useState(true);
  const [sortOrder, setSortOrder] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<"En" | "Ar" | "Ru">("En");

  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setTab("En");
    setF({
      altAr: row?.altAr ?? "",
      altEn: row?.altEn ?? "",
      altRu: row?.altRu ?? "",
      imageAr: row?.imageAr ?? "",
      imageEn: row?.imageEn ?? "",
      imageRu: row?.imageRu ?? "",
      imageMobileAr: row?.imageMobileAr ?? "",
      imageMobileEn: row?.imageMobileEn ?? "",
      imageMobileRu: row?.imageMobileRu ?? "",
      href: row?.href ?? "",
      // `datetime-local` wants `YYYY-MM-DDTHH:mm`; the API returns full ISO.
      startsAt: row?.startsAt?.slice(0, 16) ?? "",
      endsAt: row?.endsAt?.slice(0, 16) ?? "",
    });
    setIsExternal(row?.isExternal ?? false);
    setActive(row?.active ?? true);
    setSortOrder(row?.sortOrder ?? 0);
  }, [open, row]);

  const save = async (): Promise<void> => {
    if (f.startsAt && f.endsAt && new Date(f.endsAt) < new Date(f.startsAt)) {
      setError("The end date is before the start date.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const opt = (k: string): string | undefined => f[k]?.trim() || undefined;
      await saveBanner({
        ...(row ? { id: Number(row.id) } : {}),
        altAr: opt("altAr"),
        altEn: opt("altEn"),
        altRu: opt("altRu"),
        imageAr: opt("imageAr"),
        imageEn: opt("imageEn"),
        imageRu: opt("imageRu"),
        imageMobileAr: opt("imageMobileAr"),
        imageMobileEn: opt("imageMobileEn"),
        imageMobileRu: opt("imageMobileRu"),
        href: opt("href"),
        isExternal,
        active,
        sortOrder,
        startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : undefined,
        endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : undefined,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={row ? (row.altEn ?? `Banner ${row.id}`) : "New banner"}
      description="Banners"
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy && <Spinner />}
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Artwork is per-locale because banners have text baked into the image,
            so a campaign legitimately ships one language at a time. Tabs keep
            nine media slots from becoming an endless scroll. */}
        <div className="flex gap-1 sm:col-span-2" role="tablist">
          {LOCALES.map((l) => (
            <button
              key={l.key}
              type="button"
              role="tab"
              aria-selected={tab === l.key}
              onClick={() => setTab(l.key)}
              className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-semibold transition ${
                tab === l.key
                  ? "bg-[var(--color-primary)] text-white"
                  : "bg-[var(--surface-2)] text-[var(--text-body)]"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        <TextField
          label={`Alt text (${tab})`}
          wide
          value={f[`alt${tab}`] ?? ""}
          onChange={set(`alt${tab}`)}
          maxLength={255}
          hint="Describes the image for screen readers and when art fails to load"
        />
        <MediaInput
          label={`Desktop art (${tab})`}
          value={f[`image${tab}`] ?? ""}
          onChange={set(`image${tab}`)}
          folder="banners"
        />
        <MediaInput
          label={`Mobile art (${tab})`}
          value={f[`imageMobile${tab}`] ?? ""}
          onChange={set(`imageMobile${tab}`)}
          folder="banners"
        />

        <TextField
          label="Link"
          wide
          value={f.href ?? ""}
          onChange={set("href")}
          maxLength={500}
        />
        <SwitchField
          label="External link"
          wide
          value={isExternal}
          onChange={setIsExternal}
          hint="Links into the dropshipping app rather than a route in this site"
        />

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Starts
          </span>
          <input
            type="datetime-local"
            className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
            value={f.startsAt ?? ""}
            onChange={(e) => set("startsAt")(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Ends
          </span>
          <input
            type="datetime-local"
            className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
            value={f.endsAt ?? ""}
            onChange={(e) => set("endsAt")(e.target.value)}
          />
        </label>

        <NumberField label="Sort order" value={sortOrder} onChange={setSortOrder} min={0} />
        <SwitchField label={t("col.active")} value={active} onChange={setActive} />
      </div>

      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
