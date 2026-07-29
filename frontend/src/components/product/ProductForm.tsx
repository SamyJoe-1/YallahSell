"use client";

import * as React from "react";
import Link from "next/link";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Button } from "@/components/ui/Button";
import { Stepper } from "@/components/ui/Stepper";
import { Spinner } from "@/components/ui/Modal";
import {
  LocalizedField,
  NumberField,
  SelectField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
import { MediaInput, MediaListInput } from "@/components/form/MediaInput";
import { VarietyEditor } from "./VarietyEditor";
import { OfferEditor } from "./OfferEditor";
import { StatusPanel } from "./StatusPanel";
import {
  fetchProductForm,
  saveProduct,
  type ProductFormData,
  type ProductOfferForm,
} from "@/lib/api/products";
import {
  combinations,
  MAX_COMBINATIONS,
  parseVarieties,
  serializeVarieties,
  type VarietyGroupDraft,
} from "@/lib/product-varieties";

/**
 * Create and edit a product — ONE component for both.
 *
 * Two forms would be two places to add a field and one place to forget it. The
 * only difference between the modes is what the loader returns and whether the
 * approval panel has a product to talk about, which is a prop, not a file.
 *
 * WHY A PAGE AND NOT A DIALOG (the rule the rest of the dashboard follows in
 * reverse): a dialog is for a form you can hold in your head and finish in one
 * sitting. This one carries three locales, an option matrix, per-market pricing
 * and a SKU grid, with steps that depend on each other — varieties must exist
 * before combinations can be generated. In an overlay that means no URL to
 * return to, no deep link to step 4, and a scroll container fighting the list
 * behind it.
 *
 * WHAT THIS FORM CANNOT DO: set `status`. Visibility moves only through the
 * approval workflow (the panel below), which enforces per-gate permissions. A
 * save that could also publish would make "fix a typo" a way past the gates.
 */

const STEPS = [
  { label: "Basics" },
  { label: "Content" },
  { label: "Options" },
  { label: "Markets" },
  { label: "Media" },
  { label: "Review" },
];

const SUPPLY_MODELS = [
  { value: "dropshipping", label: "Dropshipping — our stock, public" },
  { value: "shared_stock", label: "Shared stock — sellers may hold shares" },
  { value: "seller_owned", label: "Seller owned — never public" },
];

export function ProductForm({ productId }: { productId?: number }) {
  const router = useAppRouter();

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [step, setStep] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  // ── Fields ──
  const [title, setTitle] = React.useState({ ar: "", en: "", ru: "" });
  const [description, setDescription] = React.useState({ ar: "", en: "", ru: "" });
  const [slug, setSlug] = React.useState("");
  const [code, setCode] = React.useState("");
  const [badge, setBadge] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [supplyModel, setSupplyModel] = React.useState("dropshipping");
  const [sortOrder, setSortOrder] = React.useState(0);
  const [availability, setAvailability] = React.useState(true);
  const [thumbnail, setThumbnail] = React.useState("");
  const [images, setImages] = React.useState<string[]>([]);
  const [video, setVideo] = React.useState("");
  const [details, setDetails] = React.useState<Array<{ key: string; value: string }>>([]);
  const [groups, setGroups] = React.useState<VarietyGroupDraft[]>([]);
  const [offers, setOffers] = React.useState<ProductOfferForm[]>([]);
  const [updatedAt, setUpdatedAt] = React.useState<string | undefined>();

  const load = React.useCallback(() => {
    // Nothing is set synchronously here: the effect that calls this runs on
    // every mount, and a setState in its body is a second render before the
    // first has painted.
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
        setCode(p.code ?? "");
        setBadge(p.badge ?? "");
        setCategoryId(p.categoryId ? String(p.categoryId) : "");
        setSupplyModel(p.supplyModel);
        setSortOrder(p.sortOrder);
        setAvailability(p.availability);
        setThumbnail(p.thumbnail ?? "");
        setImages(p.images);
        setVideo(p.video ?? "");
        setDetails(parseDetails(p.details));
        setGroups(parseVarieties(p.varieties));
        setOffers(p.offers);
        setUpdatedAt(p.updatedAt);
      })
      .catch((e: unknown) =>
        setLoadError(e instanceof Error ? e.message : "Could not load the form."),
      );
  }, [productId]);

  React.useEffect(load, [load]);

  // ── Validation ──
  //
  // Runs against the WHOLE form, not the visible step: a wizard that validates
  // per step lets you reach Review with an empty step 1 and discover it from a
  // server error. Each message names the step it belongs to so the fix is one
  // click away.
  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!title.en.trim()) e.titleEn = "Required";
    if (!title.ar.trim()) e.titleAr = "Required";
    if (!title.ru.trim()) e.titleRu = "Required";
    if (offers.length === 0) e.offers = "A product needs at least one market.";
    if (combinations(groups).length > MAX_COMBINATIONS) {
      e.varieties = `Too many combinations (limit ${MAX_COMBINATIONS}).`;
    }
    for (const g of groups) {
      if (!g.key.trim()) e.varieties = "Every option group needs a key.";
      if (g.values.some((v) => !v.v.trim())) {
        e.varieties = "Every option value needs a machine value.";
      }
    }
    for (const o of offers) {
      const own = o.skus.filter((s) => !s.ownerSellerId);
      if (own.length === 0) {
        e.offers = "Every market needs at least one SKU.";
      }
      for (const s of own) {
        // ck_sku_price: a platform row without a price is rejected by MySQL, so
        // catching it here is the difference between a field message and a 500.
        if (!s.traderPrice || !/^\d+(\.\d{1,2})?$/.test(s.traderPrice)) {
          e.offers = "Every platform SKU needs a price like 12.50.";
        }
        if (s.virtualStock > s.stock) {
          e.offers = "Displayed stock cannot exceed real stock.";
        }
      }
    }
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
    try {
      const id = await saveProduct({
        ...(productId ? { id: productId, updatedAt } : {}),
        titleAr: title.ar.trim(),
        titleEn: title.en.trim(),
        titleRu: title.ru.trim(),
        slug: slug.trim() || undefined,
        descriptionAr: description.ar.trim() || undefined,
        descriptionEn: description.en.trim() || undefined,
        descriptionRu: description.ru.trim() || undefined,
        details: serializeDetails(details),
        varieties: serializeVarieties(groups),
        categoryId: categoryId ? Number(categoryId) : undefined,
        thumbnail: thumbnail.trim() || undefined,
        images,
        video: video.trim() || undefined,
        badge: badge.trim() || undefined,
        code: code.trim() || undefined,
        availability,
        supplyModel,
        sortOrder,
        offers: offers.map((o) => ({
          id: o.id,
          countryId: o.countryId,
          shipsFromCountryId: o.shipsFromCountryId,
          defaultTraderPrice: o.defaultTraderPrice || undefined,
          compareAtPrice: o.compareAtPrice || undefined,
          deliveryFeeOverride: o.deliveryFeeOverride || undefined,
          callcenterFeeOverride: o.callcenterFeeOverride || undefined,
          markupMinBp: o.markupMinBp,
          markupMaxBp: o.markupMaxBp,
          active: o.active,
          sortOrder: o.sortOrder,
          // A seller's private share is his record of goods held. It is never
          // sent from this form, so it can never be repriced or zeroed by an
          // admin editing the product around it.
          skus: o.skus
            .filter((s) => !s.ownerSellerId)
            .map((s) => ({
              id: s.id,
              code: s.code,
              varietyKey: s.varietyKey,
              traderPrice: s.traderPrice,
              stock: s.stock,
              virtualStock: s.virtualStock,
              shippingLaneId: s.shippingLaneId,
              active: s.active,
            })),
        })),
      });

      if (!productId) {
        // Straight to the edit route: the product now has an id, an approval
        // panel and a URL worth keeping. Leaving the user on /create would show
        // a form that would create a SECOND product on the next save.
        router.replace(`/products/${id}/edit`);
        return;
      }
      setSaved(true);
      // Re-read rather than trust local state: the server derived the slug,
      // generated SKU codes and recomputed the rollups, and the next save needs
      // the fresh `updatedAt` or it will be refused as a stale edit.
      load();
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The save failed.");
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {productId ? title.en || `Product #${productId}` : "Add product"}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {data.product ? data.product.statusLabel : "New — starts at moderator approval"}
          </p>
        </div>
        <Link href="/products">
          <Button size="sm" variant="outline">
            ← Products
          </Button>
        </Link>
      </div>

      {productId && <StatusPanel productId={productId} onMoved={load} />}

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <Stepper steps={STEPS} current={step} className="mb-5" />

        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <LocalizedField
              label="Title"
              required
              autoFocus
              value={title}
              onChange={setTitle}
              maxLength={255}
              errors={{
                ar: fieldErrors.titleAr,
                en: fieldErrors.titleEn,
                ru: fieldErrors.titleRu,
              }}
            />
            <TextField
              label="Slug"
              value={slug}
              onChange={setSlug}
              hint="Blank derives it from the English title"
              maxLength={200}
            />
            <SelectField
              label="Category"
              value={categoryId}
              onChange={setCategoryId}
              placeholder="Uncategorised"
              options={data.categories.map((c) => ({
                value: String(c.id),
                label: c.label,
              }))}
            />
            <TextField label="Code" value={code} onChange={setCode} maxLength={255} />
            <TextField
              label="Badge"
              value={badge}
              onChange={setBadge}
              hint="Decides which homepage rail this appears in"
              maxLength={120}
            />
            <SelectField
              label="Supply model"
              value={supplyModel}
              onChange={setSupplyModel}
              options={SUPPLY_MODELS}
              hint={
                supplyModel === "seller_owned"
                  ? "Seller-owned products can never reach the public marketplace."
                  : undefined
              }
            />
            <NumberField
              label="Sort order"
              value={sortOrder}
              onChange={setSortOrder}
              min={0}
            />
            <SwitchField
              label="In stock / orderable"
              value={availability}
              onChange={setAvailability}
              hint="This is availability, not visibility — the approval status decides what the marketplace shows."
            />
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <LocalizedField
              label="Description"
              multiline
              value={description}
              onChange={setDescription}
            />
            <DetailRows rows={details} onChange={setDetails} />
          </div>
        )}

        {step === 2 && (
          <>
            <VarietyEditor groups={groups} onChange={setGroups} />
            {fieldErrors.varieties && (
              <p className="mt-3 text-xs text-danger">{fieldErrors.varieties}</p>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <OfferEditor
              offers={offers}
              onChange={setOffers}
              lookups={data}
              groups={groups}
            />
            {fieldErrors.offers && (
              <p className="mt-3 text-xs text-danger">{fieldErrors.offers}</p>
            )}
          </>
        )}

        {step === 4 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <MediaInput
              label="Thumbnail"
              value={thumbnail}
              onChange={setThumbnail}
              folder="products"
            />
            <TextField
              label="Video URL"
              value={video}
              onChange={setVideo}
              maxLength={255}
            />
            <MediaListInput
              label="Gallery"
              value={images}
              onChange={setImages}
              folder="products"
              hint="The first image is the gallery's opening frame."
            />
          </div>
        )}

        {step === 5 && (
          <Review
            title={title.en}
            offers={offers}
            data={data}
            groupCount={groups.length}
            combinationCount={combinations(groups).length}
            errors={fieldErrors}
          />
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
          <Button
            size="sm"
            variant="outline"
            disabled={step === 0}
            onClick={() => setStep((s) => s - 1)}
          >
            ← Back
          </Button>
          <div className="flex items-center gap-2">
            {saved && (
              <span className="text-xs font-semibold text-success">Saved</span>
            )}
            {step < STEPS.length - 1 && (
              <Button size="sm" variant="outline" onClick={() => setStep((s) => s + 1)}>
                Next →
              </Button>
            )}
            <Button size="sm" disabled={busy} onClick={() => void submit()}>
              {busy && <Spinner />}
              {productId ? "Save changes" : "Create product"}
            </Button>
          </div>
        </div>

        {error && (
          <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Steps that are too small for their own file ──────────────────────────────

/**
 * `products.details` — free-form spec rows for the description panel.
 *
 * Not the variety definition, and deliberately not stored as one: these rows
 * have no role in SKU selection, and overloading one column with both is what
 * migration 005 existed to undo.
 */
function DetailRows({
  rows,
  onChange,
}: {
  rows: Array<{ key: string; value: string }>;
  onChange: (r: Array<{ key: string; value: string }>) => void;
}) {
  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Specifications
      </span>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <TextField
            label=""
            value={r.key}
            placeholder="Material"
            onChange={(v) =>
              onChange(rows.map((x, j) => (j === i ? { ...x, key: v } : x)))
            }
          />
          <TextField
            label=""
            value={r.value}
            placeholder="Cotton"
            onChange={(v) =>
              onChange(rows.map((x, j) => (j === i ? { ...x, value: v } : x)))
            }
          />
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
            className="h-10 shrink-0 rounded-[var(--radius-md)] bg-neutral-500 px-2.5 text-xs font-semibold text-white"
          >
            ✕
          </button>
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => onChange([...rows, { key: "", value: "" }])}
      >
        + Add row
      </Button>
    </div>
  );
}

function Review({
  title,
  offers,
  data,
  groupCount,
  combinationCount,
  errors,
}: {
  title: string;
  offers: ProductOfferForm[];
  data: ProductFormData;
  groupCount: number;
  combinationCount: number;
  errors: Record<string, string>;
}) {
  const problems = Object.values(errors);
  const skuTotal = offers.reduce(
    (n, o) => n + o.skus.filter((s) => !s.ownerSellerId).length,
    0,
  );

  return (
    <div className="flex flex-col gap-4">
      {problems.length > 0 && (
        <ul className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {problems.map((p) => (
            <li key={p}>• {p}</li>
          ))}
        </ul>
      )}

      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <Row label="Title" value={title || "—"} />
        <Row label="Option groups" value={`${groupCount} (${combinationCount} combinations)`} />
        <Row label="Markets" value={String(offers.length)} />
        <Row label="Platform SKUs" value={String(skuTotal)} />
      </dl>

      <ul className="flex flex-col gap-1.5 text-sm">
        {offers.map((o) => {
          const c = data.countries.find((x) => x.id === o.countryId);
          const own = o.skus.filter((s) => !s.ownerSellerId);
          const units = own.reduce((n, s) => n + s.stock, 0);
          return (
            <li
              key={o.countryId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2"
            >
              <span className="font-medium">
                {c?.name ?? o.countryId}
                {!o.active && (
                  <span className="ms-2 text-xs text-[var(--text-muted)]">(inactive)</span>
                )}
              </span>
              <span className="text-xs text-[var(--text-body)]">
                {own.length} SKU{own.length === 1 ? "" : "s"} · {units} units ·{" "}
                {c?.currencyCode}
              </span>
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-[var(--text-body)]">
        Saving does not publish. The product moves through the approval gates
        above, and only <code>accepted_admin</code> is visible on the
        marketplace.
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)]/60 px-3 py-2">
      <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
      </dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

// ── details ⇄ JSON ───────────────────────────────────────────────────────────

function parseDetails(raw?: string | null): Array<{ key: string; value: string }> {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((r): { key: string; value: string } | null => {
        if (typeof r !== "object" || r === null) return null;
        const rec = r as Record<string, unknown>;
        const key = typeof rec.key === "string" ? rec.key : "";
        const value = typeof rec.value === "string" ? rec.value : "";
        return key || value ? { key, value } : null;
      })
      .filter((r): r is { key: string; value: string } => r !== null);
  } catch {
    return [];
  }
}

function serializeDetails(
  rows: Array<{ key: string; value: string }>,
): string | undefined {
  const clean = rows
    .map((r) => ({ key: r.key.trim(), value: r.value.trim() }))
    .filter((r) => r.key !== "" && r.value !== "");
  return clean.length === 0 ? undefined : JSON.stringify(clean);
}
