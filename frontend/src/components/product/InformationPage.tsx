"use client";

import * as React from "react";
import CreatableSelect from "react-select/creatable";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import {
  fieldClass,
  FieldShell,
  LocalizedField,
  SearchSelectField,
  TextField,
} from "@/components/form/Field";
import { RichTextField } from "@/components/form/RichTextField";
import {
  SALE_TYPE_CHIPS,
  saleTypeSelection,
  ToggleChips,
} from "@/components/form/ToggleChips";
import { MediaInput, MediaListInput } from "@/components/form/MediaInput";
import { ProductNav } from "./ProductNav";
import { fetchProductForm, type ProductFormData } from "@/lib/api/products";
import { saveProductContent } from "@/lib/api/product-pages";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/**
 * PART 1 — the product's information, and nothing else.
 *
 * WHAT IS ON THIS PAGE is a closed list: title, description, category,
 * thumbnail, gallery, slug, keywords. That is the create wizard's step 1 plus
 * the media step plus the metadata, which is exactly the set the owner asked
 * for.
 *
 * WHAT IS DELIBERATELY NOT HERE: markets, countries, variants, SKUs, prices,
 * stock, and `status`. Not hidden — ABSENT. The payload this page builds has no
 * key for any of them, so a save from here physically cannot move a price or a
 * unit of stock, however this component is edited later.
 *
 * That guarantee is the whole reason the pages were split. When one form owned
 * all of it, saving a typo fix re-wrote every offer and every SKU the form
 * merely happened to have loaded — including whatever someone else had changed
 * in the meantime.
 */
export function InformationPage({ productId }: { productId: number }) {
  const user = useDashboardUser();
  const canEdit = (user?.permissions ?? []).includes("products.manage");

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const [title, setTitle] = React.useState({ ar: "", en: "", ru: "" });
  const [description, setDescription] = React.useState({ ar: "", en: "", ru: "" });
  const [slug, setSlug] = React.useState("");
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [categoryId, setCategoryId] = React.useState("");
  /**
   * Sale type (012). Editable here and not only in the wizard — a product
   * typed wrong at creation would otherwise have to be deleted and rebuilt.
   * The server refuses to untick a type that still holds SKUs.
   */
  const [isDropshipping, setIsDropshipping] = React.useState(true);
  const [isWholesale, setIsWholesale] = React.useState(false);
  const [thumbnail, setThumbnail] = React.useState("");
  const [images, setImages] = React.useState<string[]>([]);
  const [keywords, setKeywords] = React.useState<string[]>([]);
  const [updatedAt, setUpdatedAt] = React.useState<string | undefined>();

  const load = React.useCallback(() => {
    fetchProductForm(productId)
      .then((d) => {
        setLoadError(null);
        setData(d);
        const p = d.product;
        if (!p) return;
        setTitle({ ar: p.titleAr, en: p.titleEn, ru: p.titleRu });
        setDescription({
          ar: p.descriptionAr ?? "",
          en: p.descriptionEn ?? "",
          ru: p.descriptionRu ?? "",
        });
        setSlug(p.slug);
        // A saved product already has a slug somebody accepted; deriving over
        // it from the title would silently change a live URL.
        setSlugTouched(Boolean(p.slug));
        setCategoryId(p.categoryId ? String(p.categoryId) : "");
        setIsDropshipping(p.isDropshipping);
        setIsWholesale(p.isWholesale);
        setThumbnail(p.thumbnail ?? "");
        setImages(p.images);
        setKeywords(parseKeywords(p.keywords));
        setUpdatedAt(p.updatedAt);
      })
      .catch((e: unknown) =>
        setLoadError(e instanceof Error ? e.message : "Could not load the product."),
      );
  }, [productId]);

  React.useEffect(load, [load]);

  /** Typing a title derives the slug — until somebody edits the slug by hand. */
  const changeTitle = (v: { ar: string; en: string; ru: string }): void => {
    setTitle(v);
    if (!slugTouched) setSlug(slugify(v.en));
  };

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!title.en.trim()) e.titleEn = "Required";
    if (!title.ar.trim()) e.titleAr = "Required";
    if (!title.ru.trim()) e.titleRu = "Required";
    if (!categoryId) e.categoryId = "Required";
    if (!isDropshipping && !isWholesale) {
      e.saleType = "Pick at least one sale type.";
    }
    if (!thumbnail.trim()) e.thumbnail = "Required";
    return e;
  };

  const submit = async (): Promise<void> => {
    const e = validate();
    setFieldErrors(e);
    if (Object.keys(e).length > 0) {
      setError("Some fields need attention — see the messages above.");
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await saveProductContent({
        id: productId,
        updatedAt,
        titleAr: title.ar.trim(),
        titleEn: title.en.trim(),
        titleRu: title.ru.trim(),
        slug: slug.trim() || undefined,
        descriptionAr: description.ar.trim() || undefined,
        descriptionEn: description.en.trim() || undefined,
        descriptionRu: description.ru.trim() || undefined,
        categoryId: categoryId ? Number(categoryId) : undefined,
        isDropshipping,
        isWholesale,
        thumbnail: thumbnail.trim() || undefined,
        images,
        keywords: JSON.stringify(keywords),
      });
      setSaved(true);
      // Re-read rather than trust local state: the server derived the slug and
      // moved `updatedAt`, and the next save needs the fresh token or it will
      // be refused as a stale edit.
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The save failed.");
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={load}>
          Retry
        </Button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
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
      <ProductNav productId={productId} />

      {/*
        The approval panel is NOT here. It moved to its own Status tab, because
        it is not information about the product — it is a decision about it,
        made by different people holding different gate permissions. Sitting it
        under the title field invited "fix a typo" and "publish to the
        marketplace" to feel like one action.
      */}

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <LocalizedField
            label="Title"
            required
            value={title}
            onChange={changeTitle}
            maxLength={255}
            errors={{
              ar: fieldErrors.titleAr,
              en: fieldErrors.titleEn,
              ru: fieldErrors.titleRu,
            }}
          />
          <RichTextField
            label="Description"
            value={description}
            onChange={setDescription}
          />
          <SearchSelectField
            label="Category"
            required
            wide
            value={categoryId}
            onChange={setCategoryId}
            disabled={!canEdit}
            error={fieldErrors.categoryId}
            placeholder="Search categories…"
            options={data.categories.map((c) => ({
              value: String(c.id),
              label: c.label,
            }))}
          />

          <FieldShell label="Sale type" required wide group error={fieldErrors.saleType}>
            <ToggleChips
              ariaLabel="Sale type"
              options={SALE_TYPE_CHIPS}
              selected={saleTypeSelection(isDropshipping, isWholesale)}
              disabled={!canEdit}
              onChange={(next) => {
                setIsDropshipping(next.includes("dropshipping"));
                setIsWholesale(next.includes("wholesale"));
              }}
            />
          </FieldShell>
        </div>

        <Divider>Media</Divider>

        <div className="grid gap-4 sm:grid-cols-2">
          <MediaInput
            label="Thumbnail"
            required
            wide
            value={thumbnail}
            onChange={setThumbnail}
            disabled={!canEdit}
            error={fieldErrors.thumbnail}
            folder="products"
          />
          <MediaListInput
            label="Gallery"
            value={images}
            onChange={setImages}
            folder="products"
            accept="image/*,video/*"
          />
        </div>

        <Divider>Metadata</Divider>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Slug"
            value={slug}
            onChange={(v) => {
              setSlugTouched(true);
              setSlug(v);
            }}
            disabled={!canEdit}
            hint="The public URL. Changing it on a live product breaks existing links."
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
              Search keywords
            </span>
            <CreatableSelect
              isMulti
              isDisabled={!canEdit}
              classNamePrefix="rs"
              placeholder="Type a keyword and press enter…"
              value={keywords.map((k) => ({ value: k, label: k }))}
              options={[]}
              onChange={(opts) =>
                setKeywords((opts ?? []).map((o) => (o as { value: string }).value))
              }
            />
            <span className="text-[11px] text-[var(--text-muted)]">
              What buyers type to find this. Not shown on the product page.
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
          {saved && <span className="text-xs font-semibold text-success">Saved</span>}
          {error && <span className="text-xs font-medium text-danger">{error}</span>}
          {/*
            Hidden rather than disabled for a user without `products.manage` —
            the same rule the nav follows. Every field above is already
            read-only for them, so there is nothing here to submit.
          */}
          {canEdit && (
            <Button size="sm" disabled={busy} onClick={() => void submit()}>
              {busy && <Spinner />}
              Save information
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Divider({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 mt-6 border-t border-[var(--border)] pt-4 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
      {children}
    </p>
  );
}

/** Tolerant: a malformed blob degrades to "no keywords", never a thrown page. */
function parseKeywords(raw?: string): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200);
}
