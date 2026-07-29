"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, Num, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchCollections, type AdminCollectionRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { LocalizedField, NumberField, SwitchField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { saveCollection } from "@/lib/api/admin-mutations";

/**
 * Collections — editorial grouping, orthogonal to Category.
 *
 * A product belongs to exactly ONE category (taxonomy) but to any number of
 * collections (merchandising). That is why this is a separate section rather
 * than a flag on Categories.
 *
 * A dialog, not a page: name in three locales, a slug, an image and two flags.
 * The rule is in CreateProductPage — a form you can hold in your head belongs
 * in an overlay.
 *
 * `showDate={false}`: `categories` has no `created_at`, and an inert date
 * filter is worse than a missing one because someone will use it to explain a
 * result.
 */
export default function CollectionsPage() {
  const { t } = useI18n();
  const create = useDialog();
  const edit = useRowDialog<AdminCollectionRow>();
  const remove = useRowDialog<AdminCollectionRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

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
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.image} alt="" className="h-7 w-7 rounded object-cover" />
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
        headerActions={[
          {
            key: "create",
            label: "Add collection",
            permission: "collections.manage",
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

      <CollectionFormDialog open={create.open} row={null} onClose={create.close} onSaved={refresh} />
      <CollectionFormDialog open={edit.open} row={edit.row} onClose={edit.close} onSaved={refresh} />
      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="collection"
        id={remove.row?.id ?? null}
        name={remove.row?.nameEn}
        onDone={refresh}
      />
    </>
  );
}

function CollectionFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminCollectionRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = React.useState({ ar: "", en: "", ru: "" });
  const [slug, setSlug] = React.useState("");
  const [image, setImage] = React.useState("");
  const [active, setActive] = React.useState(true);
  const [sortOrder, setSortOrder] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setFieldErrors({});
    // The list row carries all three locales precisely so this is a pure
    // in-memory populate — no fetch, no spinner, no empty first frame.
    setName({ ar: row?.nameAr ?? "", en: row?.nameEn ?? "", ru: row?.nameRu ?? "" });
    setSlug(row?.slug ?? "");
    setImage(row?.image ?? "");
    setActive(row?.active ?? true);
    setSortOrder(row?.sortOrder ?? 0);
  }, [open, row]);

  const save = async (): Promise<void> => {
    const e: Record<string, string> = {};
    if (!name.en.trim()) e.nameEn = "Required";
    if (!name.ar.trim()) e.nameAr = "Required";
    if (!name.ru.trim()) e.nameRu = "Required";
    setFieldErrors(e);
    if (Object.keys(e).length) return;

    setBusy(true);
    setError(null);
    try {
      await saveCollection({
        ...(row ? { id: Number(row.id) } : {}),
        nameAr: name.ar.trim(),
        nameEn: name.en.trim(),
        nameRu: name.ru.trim(),
        // Blank slug means "derive it from the English name" — the server
        // generates and de-duplicates it, so the field is genuinely optional.
        slug: slug.trim() || undefined,
        image: image.trim() || undefined,
        active,
        sortOrder,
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
      title={row ? row.nameEn : "New collection"}
      description="Collections"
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
        <LocalizedField
          label="Name"
          required
          autoFocus
          value={name}
          onChange={setName}
          maxLength={150}
          errors={{ ar: fieldErrors.nameAr, en: fieldErrors.nameEn, ru: fieldErrors.nameRu }}
        />
        <TextField
          label="Slug"
          value={slug}
          onChange={setSlug}
          hint="Leave blank to generate from the English name"
          maxLength={150}
        />
        <NumberField label="Sort order" value={sortOrder} onChange={setSortOrder} min={0} />
        <SwitchField label={t("col.active")} value={active} onChange={setActive} />
        <MediaInput
          label="Image"
          wide
          value={image}
          onChange={setImage}
          folder="collections"
        />
      </div>
      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
