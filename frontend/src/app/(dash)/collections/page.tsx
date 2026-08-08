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
import {
  maxLength,
  required,
  slug as slugRule,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { saveCollection } from "@/lib/api/admin-mutations";

interface CollectionValues extends Record<string, unknown> {
  nameEn: string;
  nameAr: string;
  nameRu: string;
  slug: string;
  image: string;
  active: boolean;
  sortOrder: number;
}

const COLLECTION_SCHEMA: FormSchema<CollectionValues> = {
  nameEn: { label: "Name (English)", rules: [required(), maxLength(150)] },
  nameAr: { label: "Name (Arabic)", rules: [required(), maxLength(150)] },
  nameRu: { label: "Name (Russian)", rules: [required(), maxLength(150)] },
  slug: { label: "Slug", rules: [slugRule(), maxLength(150)] },
  image: { label: "Image", rules: [] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
};

const EMPTY_COLLECTION: CollectionValues = {
  nameEn: "",
  nameAr: "",
  nameRu: "",
  slug: "",
  image: "",
  active: true,
  sortOrder: 0,
};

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

  const form = useEntityForm<CollectionValues>({
    initial: EMPTY_COLLECTION,
    schema: COLLECTION_SCHEMA,
    source: "collections",
    successMessage: row ? "Collection updated" : "Collection created",
    serverFields: [{ match: /slug .* (is already|taken)/i, field: "slug" }],
    onSubmit: async (v) => {
      await saveCollection({
        ...(row ? { id: Number(row.id) } : {}),
        nameAr: v.nameAr.trim(),
        nameEn: v.nameEn.trim(),
        nameRu: v.nameRu.trim(),
        // Blank slug means "derive it from the English name" — the server
        // generates and de-duplicates it, so the field is genuinely optional.
        slug: v.slug.trim() || undefined,
        image: v.image.trim() || undefined,
        active: v.active,
        sortOrder: v.sortOrder,
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (!open) return;
    // The list row carries all three locales precisely so this is a pure
    // in-memory populate — no fetch, no spinner, no empty first frame.
    reset({
      nameAr: row?.nameAr ?? "",
      nameEn: row?.nameEn ?? "",
      nameRu: row?.nameRu ?? "",
      slug: row?.slug ?? "",
      image: row?.image ?? "",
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={form.busy}
      size="lg"
      title={row ? row.nameEn : "New collection"}
      description="Collections"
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
        <LocalizedField
          label="Name"
          required
          autoFocus
          maxLength={150}
          names={{ en: "nameEn", ar: "nameAr", ru: "nameRu" }}
          value={{
            en: form.values.nameEn,
            ar: form.values.nameAr,
            ru: form.values.nameRu,
          }}
          onChange={(v) =>
            form.patch({ nameEn: v.en, nameAr: v.ar, nameRu: v.ru })
          }
          errors={{
            en: form.errors.nameEn,
            ar: form.errors.nameAr,
            ru: form.errors.nameRu,
          }}
        />
        <TextField
          {...form.field("slug")}
          value={form.values.slug}
          onChange={(v) => form.setValue("slug", v)}
          hint="Leave blank to generate from the English name"
          maxLength={150}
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
        <MediaInput
          {...form.field("image")}
          wide
          value={form.values.image}
          onChange={(v) => form.setValue("image", v)}
          folder="collections"
        />
      </div>
    </Modal>
  );
}
