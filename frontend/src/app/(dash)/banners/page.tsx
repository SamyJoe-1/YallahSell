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
import {
  DateTimeField,
  NumberField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import {
  maxLength,
  notBefore,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { saveBanner } from "@/lib/api/admin-mutations";

interface BannerValues extends Record<string, unknown> {
  altAr: string;
  altEn: string;
  altRu: string;
  imageAr: string;
  imageEn: string;
  imageRu: string;
  imageMobileAr: string;
  imageMobileEn: string;
  imageMobileRu: string;
  href: string;
  startsAt: string;
  endsAt: string;
  isExternal: boolean;
  active: boolean;
  sortOrder: number;
}

/**
 * Nothing here is required, and that is correct: artwork is per-locale because
 * banners have text baked into the image, so a campaign legitimately ships one
 * language at a time and a half-filled banner is a valid draft.
 *
 * The one real constraint is the window — a schedule that ends before it starts
 * is a banner that never shows, which is silent breakage rather than an error.
 */
const ALT = { rules: [maxLength(255)] };
const MEDIA = { rules: [] };

const BANNER_SCHEMA: FormSchema<BannerValues> = {
  altEn: { label: "Alt text (English)", ...ALT },
  altAr: { label: "Alt text (Arabic)", ...ALT },
  altRu: { label: "Alt text (Russian)", ...ALT },
  imageEn: { label: "Desktop art (English)", ...MEDIA },
  imageAr: { label: "Desktop art (Arabic)", ...MEDIA },
  imageRu: { label: "Desktop art (Russian)", ...MEDIA },
  imageMobileEn: { label: "Mobile art (English)", ...MEDIA },
  imageMobileAr: { label: "Mobile art (Arabic)", ...MEDIA },
  imageMobileRu: { label: "Mobile art (Russian)", ...MEDIA },
  href: { label: "Link", rules: [maxLength(500)] },
  startsAt: { label: "Starts", rules: [] },
  endsAt: { label: "Ends", rules: [notBefore("startsAt", "the start date")] },
  isExternal: { label: "External link", rules: [] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
};

const EMPTY_BANNER: BannerValues = {
  altAr: "",
  altEn: "",
  altRu: "",
  imageAr: "",
  imageEn: "",
  imageRu: "",
  imageMobileAr: "",
  imageMobileEn: "",
  imageMobileRu: "",
  href: "",
  startsAt: "",
  endsAt: "",
  isExternal: false,
  active: true,
  sortOrder: 0,
};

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
  const [tab, setTab] = React.useState<"En" | "Ar" | "Ru">("En");

  const form = useEntityForm<BannerValues>({
    initial: EMPTY_BANNER,
    schema: BANNER_SCHEMA,
    source: "banners",
    successMessage: row ? "Banner updated" : "Banner created",
    onSubmit: async (v) => {
      const opt = (s: string): string | undefined => s.trim() || undefined;
      await saveBanner({
        ...(row ? { id: Number(row.id) } : {}),
        altAr: opt(v.altAr),
        altEn: opt(v.altEn),
        altRu: opt(v.altRu),
        imageAr: opt(v.imageAr),
        imageEn: opt(v.imageEn),
        imageRu: opt(v.imageRu),
        imageMobileAr: opt(v.imageMobileAr),
        imageMobileEn: opt(v.imageMobileEn),
        imageMobileRu: opt(v.imageMobileRu),
        href: opt(v.href),
        isExternal: v.isExternal,
        active: v.active,
        sortOrder: v.sortOrder,
        startsAt: v.startsAt ? new Date(v.startsAt).toISOString() : undefined,
        endsAt: v.endsAt ? new Date(v.endsAt).toISOString() : undefined,
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (!open) return;
    setTab("En");
    reset({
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
      isExternal: row?.isExternal ?? false,
      active: row?.active ?? true,
      sortOrder: row?.sortOrder ?? 0,
    });
  }, [open, row, reset]);

  const save = async (): Promise<void> => {
    if (await form.submit()) {
      onSaved();
      onClose();
    }
  };

  /**
   * The nine media slots and three alt texts are addressed by locale suffix.
   * A cast is needed because the key is assembled at runtime — it is checked
   * against the schema by `form.field`, which throws on an unknown key, so a
   * typo here fails loudly on render rather than silently skipping validation.
   */
  const localized = (base: string): keyof BannerValues & string =>
    `${base}${tab}` as keyof BannerValues & string;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={form.busy}
      size="lg"
      title={row ? (row.altEn ?? `Banner ${row.id}`) : "New banner"}
      description="Banners"
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={form.busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={form.busy}>
            {form.busy && <Spinner />}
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
          {...form.field(localized("alt"))}
          wide
          value={String(form.values[localized("alt")])}
          onChange={(v) => form.setValue(localized("alt"), v)}
          maxLength={255}
          hint="Describes the image for screen readers and when art fails to load"
        />
        <MediaInput
          {...form.field(localized("image"))}
          value={String(form.values[localized("image")])}
          onChange={(v) => form.setValue(localized("image"), v)}
          folder="banners"
        />
        <MediaInput
          {...form.field(localized("imageMobile"))}
          value={String(form.values[localized("imageMobile")])}
          onChange={(v) => form.setValue(localized("imageMobile"), v)}
          folder="banners"
        />

        <TextField
          {...form.field("href")}
          wide
          value={form.values.href}
          onChange={(v) => form.setValue("href", v)}
          maxLength={500}
        />
        <SwitchField
          label="External link"
          wide
          value={form.values.isExternal}
          onChange={(v) => form.setValue("isExternal", v)}
          hint="Links into the dropshipping app rather than a route in this site"
        />

        <DateTimeField
          {...form.field("startsAt")}
          value={form.values.startsAt}
          onChange={(v) => form.setValue("startsAt", v)}
        />
        <DateTimeField
          {...form.field("endsAt")}
          value={form.values.endsAt}
          onChange={(v) => form.setValue("endsAt", v)}
        />

        <NumberField
          {...form.field("sortOrder")}
          value={form.values.sortOrder}
          onChange={(v) => form.setValue("sortOrder", v)}
          min={0}
        />
        <SwitchField
          label={t("col.active")}
          value={form.values.active}
          onChange={(v) => form.setValue("active", v)}
        />
      </div>
    </Modal>
  );
}
