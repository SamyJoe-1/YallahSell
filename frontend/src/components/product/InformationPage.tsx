"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import {
  LocalizedField,
  SearchSelectField,
  TextField,
} from "@/components/form/Field";
import { KeywordsSelect } from "@/components/form/KeywordsSelect";
import { PRODUCT_BADGES } from "@/lib/product-badges";
import { RichTextField } from "@/components/form/RichTextField";
import { MediaInput, MediaListInput } from "@/components/form/MediaInput";
import {
  custom,
  failuresToErrors,
  maxLength,
  required,
  reportValidation,
  validateValues,
  type FormSchema,
} from "@/lib/form";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { ProductNav } from "./ProductNav";
import { ProductPerishableIcon } from "@/components/stock/PerishableIcon";
import { fetchProductForm, type ProductFormData } from "@/lib/api/products";
import { saveProductContent } from "@/lib/api/product-pages";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/**
 * The catalog storefront app (its own Next app on the products subdomain), the
 * same constant the Products table's "View" row action opens — so the dialog's
 * View button can never point at a different host than the rest of the section.
 */
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

interface InformationValues extends Record<string, unknown> {
  titleEn: string;
  titleAr: string;
  titleRu: string;
  categoryId: string;
  thumbnail: string;
}

/**
 * Unlike the create wizard, the Russian title IS required here.
 *
 * The wizard writes `title_ru` from the English one when it is left blank, so a
 * product can legitimately arrive with an untranslated Russian title. This page
 * is where that gets finished — it edits an existing row, so the fallback has
 * already been spent and asking for the real translation is the point.
 */
const INFORMATION_SCHEMA: FormSchema<InformationValues> = {
  titleEn: { label: "Title (English)", rules: [required(), maxLength(255)] },
  titleAr: { label: "Title (Arabic)", rules: [required(), maxLength(255)] },
  titleRu: { label: "Title (Russian)", rules: [required(), maxLength(255)] },
  categoryId: {
    label: "Category",
    rules: [
      custom((v, { label }) =>
        v
          ? null
          : `${label} field is required — it decides where the product is browsed from`,
      ),
    ],
  },
  thumbnail: {
    label: "Thumbnail",
    rules: [
      custom((v, { label }) =>
        String(v ?? "").trim()
          ? null
          : `${label} field is required — it is the image on every product card`,
      ),
    ],
  },
};

/**
 * PART 1 — the product's information, and nothing else.
 *
 * WHAT IS ON THIS PAGE is a closed list: title, description, category,
 * thumbnail, gallery, slug, keywords. That is the create wizard's step 1 plus
 * the media step plus the metadata, which is exactly the set the owner asked
 * for.
 *
 * WHAT IS DELIBERATELY NOT HERE: markets, countries, variants, SKUs, prices,
 * stock, `status`, and — since they moved to Markets & SKUs — the sale-type
 * toggle and the "Show price on marketplace" gate. Not hidden — ABSENT from the
 * UI. The payload still carries the three flags (the input type requires them)
 * but only as the unchanged values this page loaded.
 *
 * That guarantee is the whole reason the pages were split. When one form owned
 * all of it, saving a typo fix re-wrote every offer and every SKU the form
 * merely happened to have loaded — including whatever someone else had changed
 * in the meantime.
 */
export function InformationPage({ productId }: { productId: number }) {
  const user = useDashboardUser();
  const canEdit = (user?.permissions ?? []).includes("products.manage");
  const router = useAppRouter();

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const [title, setTitle] = React.useState({ ar: "", en: "", ru: "" });
  const [description, setDescription] = React.useState({ ar: "", en: "", ru: "" });
  const [slug, setSlug] = React.useState("");
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [categoryId, setCategoryId] = React.useState("");
  /** `products.badge` — one of `PRODUCT_BADGES` by value, or "" for none. */
  const [badge, setBadge] = React.useState("");
  /**
   * Traders assigned to this product (`product_traders`). Drives the
   * `{country}-{trader}-…` prefix on a brand-new SKU's generated code —
   * never touches an already-stored SKU.
   */
  const [traderIds, setTraderIds] = React.useState<number[]>([]);
  /**
   * Sale type (012) and the price gate (017) are EDITED on the Markets & SKUs
   * tab now, not here — they belong next to the two sale-type cards and the
   * money they gate. They are still loaded and echoed back unchanged in this
   * page's payload only because `SaveProductContentInput` requires all three
   * (an omitted flag would fall to the column default and silently retype the
   * product); `assertUnchanged(updatedAt)` rejects a stale echo if the other
   * tab moved them in between.
   */
  const [isDropshipping, setIsDropshipping] = React.useState(true);
  const [isWholesale, setIsWholesale] = React.useState(false);
  const [showPrice, setShowPrice] = React.useState(true);
  const [showRequest, setShowRequest] = React.useState(true);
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
        setBadge(p.badge ?? "");
        setTraderIds(p.traderIds ?? []);
        setIsDropshipping(p.isDropshipping);
        setIsWholesale(p.isWholesale);
        setShowPrice(p.showPrice);
        setShowRequest(p.showRequest);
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

  /**
   * The same schema shape as the create wizard, run through the same engine.
   *
   * This page and step 0 of `ProductForm` edit the SAME columns, so they must
   * agree on what is acceptable — they used to disagree, and this one said
   * `"Required"` where the wizard explained itself.
   */
  const submit = async (): Promise<void> => {
    const found = validateValues(INFORMATION_SCHEMA, {
      titleEn: title.en,
      titleAr: title.ar,
      titleRu: title.ru,
      categoryId,
      thumbnail,
    });
    setFieldErrors(failuresToErrors(found));
    if (!reportValidation(found)) return;

    setBusy(true);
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
        // "" (No badge) omits the key → server stores NULL.
        badge: badge || undefined,
        isDropshipping,
        isWholesale,
        showPrice,
        showRequest,
        thumbnail: thumbnail.trim() || undefined,
        images,
        keywords: JSON.stringify(keywords),
        // Always sent, even empty — this page OWNS the assignment, so
        // unchecking every trader must actually clear it rather than being
        // mistaken for "this caller doesn't touch traders" (see the input's
        // "absent = leave alone, empty = unassign all" contract).
        traderIds,
      });
      setSaved(true);
      // Re-read rather than trust local state: the server derived the slug and
      // moved `updatedAt`, and the next save needs the fresh token or it will
      // be refused as a stale edit.
      load();

      // The save IS the next decision — same three-button result dialog the
      // order create/import flows use (`popup.choose`): View opens the public
      // catalog page in a new tab, Close just dismisses, Back returns to the
      // Products table.
      const publicSlug = slug.trim() || slugify(title.en);
      const next = await popup.choose({
        type: "success",
        title: "Information saved",
        message: "The product information has been updated.",
        actions: [
          { key: "view", label: "View on catalog" },
          { key: "close", label: "Close", variant: "outline" },
          { key: "back", label: "Back to products", variant: "ghost" },
        ],
      });
      if (next === "view") {
        window.open(`${PRODUCTS_URL}/product/${publicSlug}`, "_blank", "noopener");
      } else if (next === "back") {
        router.push("/products");
      }
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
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
            labelAddon={<ProductPerishableIcon productId={productId} />}
            required
            value={title}
            onChange={changeTitle}
            maxLength={255}
            names={{ en: "titleEn", ar: "titleAr", ru: "titleRu" }}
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
          {/* Category (required) and Badge (optional curated pill) share one
              row; each drops to its own line when the panel is single-column. */}
          <SearchSelectField
            label="Category"
            required
            name="categoryId"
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
          <SearchSelectField
            label="Badge"
            name="badge"
            value={badge}
            onChange={setBadge}
            disabled={!canEdit}
            placeholder="No badge"
            options={[
              { value: "", label: "No badge" },
              ...PRODUCT_BADGES.map((b) => ({ value: b.value, label: b.label })),
            ]}
          />
        </div>

        {/* Assigned Traders. Only a brand-new SKU's generated code picks up
            the assignment made here — an already-stored SKU's code is never
            rewritten. */}
        {data.traders.length > 0 && (
          <fieldset className="mt-4">
            <legend className="mb-1.5 text-xs font-medium text-[var(--text-label)]">
              Assigned Traders
            </legend>
            <div className="flex flex-wrap gap-3">
              {data.traders.map((tr) => (
                <label
                  key={tr.id}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-[var(--border)] accent-[var(--color-primary)]"
                    checked={traderIds.includes(tr.id)}
                    disabled={!canEdit}
                    onChange={(e) => {
                      setTraderIds((prev) =>
                        e.target.checked
                          ? [...prev, tr.id]
                          : prev.filter((id) => id !== tr.id),
                      );
                    }}
                  />
                  <span className="font-mono text-xs font-semibold">{tr.code}</span>
                  <span>{tr.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <Divider>Media</Divider>

        <div className="grid items-start gap-4 sm:grid-cols-2">
          <MediaInput
            label="Thumbnail"
            required
            name="thumbnail"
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
            <KeywordsSelect
              value={keywords}
              onChange={setKeywords}
              disabled={!canEdit}
            />
            <span className="text-[11px] text-[var(--text-muted)]">
              What buyers type to find this. Not shown on the product page.
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
          {saved && <span className="text-xs font-semibold text-success">Saved</span>}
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
