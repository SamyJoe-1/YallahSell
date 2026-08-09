"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import {
  LocalizedField,
  NumberField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  maxLength,
  required,
  slug as slugRule,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { saveCollection } from "@/lib/api/admin-mutations";
import { fetchCollection, type AdminCollectionRow } from "@/lib/api/admin";

/**
 * Create AND edit a collection — a PAGE, not a dialog.
 *
 * One component for both modes; `collectionId` absent means create. See
 * `users/UserForm.tsx` for the reasoning behind the move off modals.
 */

interface CollectionValues extends Record<string, unknown> {
  nameEn: string;
  nameAr: string;
  nameRu: string;
  slug: string;
  image: string;
  active: boolean;
  sortOrder: number;
}

const SCHEMA: FormSchema<CollectionValues> = {
  nameEn: { label: "Name (English)", rules: [required(), maxLength(150)] },
  nameAr: { label: "Name (Arabic)", rules: [required(), maxLength(150)] },
  nameRu: { label: "Name (Russian)", rules: [required(), maxLength(150)] },
  slug: { label: "Slug", rules: [slugRule(), maxLength(150)] },
  image: { label: "Image", rules: [] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
};

const EMPTY: CollectionValues = {
  nameEn: "",
  nameAr: "",
  nameRu: "",
  slug: "",
  image: "",
  active: true,
  sortOrder: 0,
};

function seed(row: AdminCollectionRow | null): CollectionValues {
  if (!row) return EMPTY;
  return {
    nameAr: row.nameAr ?? "",
    nameEn: row.nameEn ?? "",
    nameRu: row.nameRu ?? "",
    slug: row.slug ?? "",
    image: row.image ?? "",
    active: row.active ?? true,
    sortOrder: row.sortOrder ?? 0,
  };
}

export function CollectionForm({ collectionId }: { collectionId?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const isEdit = collectionId !== undefined;

  const [row, setRow] = React.useState<AdminCollectionRow | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(!isEdit);

  const form = useEntityForm<CollectionValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "collections",
    successMessage: isEdit ? "Collection updated" : "Collection created",
    draft: { key: isEdit ? `collection:${collectionId}` : "collection:new" },
    serverFields: [{ match: /slug .* (is already|taken)/i, field: "slug" }],
    onSubmit: async (v) => {
      await saveCollection({
        ...(collectionId ? { id: Number(collectionId) } : {}),
        nameAr: v.nameAr.trim(),
        nameEn: v.nameEn.trim(),
        nameRu: v.nameRu.trim(),
        slug: v.slug.trim() || undefined,
        image: v.image.trim() || undefined,
        active: v.active,
        sortOrder: v.sortOrder,
      });
    },
  });

  const { reset } = form;

  React.useEffect(() => {
    if (!isEdit) {
      reset(seed(null));
      return;
    }
    let live = true;
    fetchCollection(collectionId)
      .then((c) => {
        if (!live) return;
        setRow(c);
        reset(seed(c));
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setLoadError(
          e instanceof Error ? e.message : "Could not load this collection.",
        );
        setReady(true);
      });
    return () => {
      live = false;
    };
  }, [isEdit, collectionId, reset]);

  const save = async (): Promise<void> => {
    if (await form.submit()) router.push("/collections");
  };

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Link href="/collections">
          <Button size="sm" variant="outline" className="mt-3">
            ← Collections
          </Button>
        </Link>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {isEdit ? row?.nameEn || "Collection" : "Add collection"}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {isEdit
              ? "Names, slug, artwork and ordering"
              : "New — editorial grouping, orthogonal to Category"}
          </p>
        </div>
        <Link href="/collections">
          <Button size="sm" variant="outline">
            ← Collections
          </Button>
        </Link>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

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
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/collections">
          <Button size="sm" variant="outline" disabled={form.busy}>
            {t("common.cancel")}
          </Button>
        </Link>
        <Button size="sm" onClick={() => void save()} disabled={form.busy}>
          {form.busy && <Spinner />}
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
