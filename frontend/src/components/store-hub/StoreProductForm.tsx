"use client";

import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { ErrorState } from "@/components/feedback/ErrorState";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useI18n } from "@/lib/i18n";
import { fetchProfileFeePicks, type ProfileFeePick } from "@/lib/api/finance";
import { formatMoney } from "@/lib/api/wallet";
import {
  fetchLandingPage,
  fetchLandingPickerFilters,
  fetchLandingProducts,
  fetchLandingSeed,
  fetchStorePreview,
  type StorePreviewDoc,
  marketLabel,
  saveLandingPage,
  type LandingEditorSku,
  type LandingImage,
  type LandingLocale,
  type LandingMarket,
  type LandingPixel,
  type LandingProductCard as CardData,
  type LandingSeed,
  type LandingTemplate,
  type StoreSettings,
} from "@/lib/api/landing";
import { LandingPreviewDialog } from "./LandingPreviewDialog";
import { Step2Product } from "@/components/landing/LandingWizard";
import {
  BasicsGrid,
  FaqPanel,
  OffersPanel,
  DeliveryRow,
  Panel,
  PhotoStrip,
  PriceRows,
  ThemeCovers,
} from "./ProductFormPanels";
import { LiveTemplateGallery } from "./LiveTemplateGallery";
import {
  contentValid,
  htmlToText,
  isoToLocalInput,
  localInputToIso,
  offersFrom,
  textToHtml,
  type LandingContentState,
} from "@/components/landing/ContentEditor";

/**
 * Add / edit ONE product of the store, inside the store hub.
 *
 * Only the product's own details are asked for: which product, its prices,
 * title, photos, quantity offers and description blocks. Everything about the
 * STORE — brand, theme, colours, pixels, trust strip, reviews, wording,
 * WhatsApp, which merchant — is managed once in the store itself, so it is
 * never asked here. The merchant is the store's owner; the page LAYOUT
 * (Card / Poster / Editorial) is picked here (104); the locale is inherited
 * (new) or kept (edit).
 *
 * Picking a product fetches the server-composed seed and fills the whole form.
 */
export function StoreProductForm({
  s,
  merchantId,
  pageId,
  onClose,
  onSaved,
}: {
  s: StoreSettings;
  merchantId?: string;
  /** Present = editing that page. */
  pageId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const me = useDashboardUser();
  const grants = me?.permissions ?? [];
  const isStaff = grants.includes("landing-pages.viewAll");
  const mayPublish = grants.includes("landing-pages.publish");
  const trusted = Boolean(s.trusted);
  const canPublish = mayPublish || trusted;
  const [previewing, setPreviewing] = React.useState(false);
  const landingMode = s.landingMode !== false;
  const [storeDoc, setStoreDoc] = React.useState<StorePreviewDoc | null>(null);
  const openPreview = (): void => {
    setPreviewing(true);
    if (!landingMode && !storeDoc) {
      fetchStorePreview(isStaff ? merchantId : undefined)
        .then(setStoreDoc)
        .catch(showError);
    }
  };
  const editing = Boolean(pageId);

  const [loading, setLoading] = React.useState(editing);
  const [loadError, setLoadError] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const [market, setMarket] = React.useState<LandingMarket>("dropshipping");
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string }>>([]);
  const [cards, setCards] = React.useState<CardData[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [page, setPage] = React.useState(1);
  // A new filter starts from page 1.
  React.useEffect(() => setPage(1), [search, categoryFilter, market]);
  const [picked, setPicked] = React.useState<CardData | null>(null);
  const [seeding, setSeeding] = React.useState(false);

  // What the landing page underneath needs but the seller is never asked.
  const [template, setTemplate] = React.useState<LandingTemplate>("card");
  const [locale, setLocale] = React.useState<LandingLocale>(s.locale);
  const [pixels, setPixels] = React.useState<LandingPixel[]>([]);

  const [seed, setSeed] = React.useState<LandingSeed | null>(null);
  const [countryId, setCountryId] = React.useState<number | null>(null);
  const [slug, setSlug] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [badge, setBadge] = React.useState("");
  const [brandName, setBrandName] = React.useState(s.name ?? "");
  const [brandMark, setBrandMark] = React.useState(s.mark ?? "");
  const [images, setImages] = React.useState<LandingImage[]>([]);
  const [skus, setSkus] = React.useState<LandingEditorSku[]>([]);
  const [feeProfileId, setFeeProfileId] = React.useState("");
  const [feeProfiles, setFeeProfiles] = React.useState<ProfileFeePick[]>([]);
  const [content, setContent] = React.useState<LandingContentState | null>(null);

  const currency = seed?.currencyCode ?? picked?.suggestedPrice?.currencyCode ?? "";

  const showError = React.useCallback((e: unknown): void => {
    const { message, reference } = friendlyMessage(e);
    notify.error(message, { reference: reference ?? undefined });
  }, []);

  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    // Seller-safe options (the admin list queries need countries.view /
    // categories.view, which sellers do not hold → empty dropdowns).
    fetchLandingPickerFilters()
      .then((f) => {
        setCategories(f.categories.map((c) => ({ id: String(c.id), name: c.name })));
      })
      .catch((e) => {
        console.error("[store-product] picker filters failed", e);
        setCategories([]);
      });
  }, []);

  /* ── edit: load the page ─────────────────────────────────────────────────── */

  React.useEffect(() => {
    if (!pageId) return;
    let alive = true;
    fetchLandingPage(pageId)
      .then((d) => {
        if (!alive) return;
        const r = d.row;
        setMarket(r.market);
        setTemplate(r.template);
        setLocale(r.locale);
        setCountryId(r.countryId);
        setSlug(d.draftSlug ?? r.slug);
        setTitle(r.title);
        setBadge(d.badge ?? "");
        setBrandName(d.merchantName);
        setBrandMark(d.merchantMark);
        setImages(d.images);
        setSkus(d.skus);
        setFeeProfileId(d.feeProfileId ? String(d.feeProfileId) : "");
        setPixels(d.pixels);
        setContent({
          theme: d.theme,
          flags: d.flags,
          trust: d.trust,
          payments: d.payments,
          details: d.details,
          reviews: d.reviews ?? { score: "", count: "", items: [] },
          editorial: d.editorial ?? null,
          copy: d.copy ?? {},
          footerText: htmlToText(d.footerHtml),
          offerEndsAt: isoToLocalInput(d.offerEndsAt),
          freeShipping: d.freeShipping,
          offers: offersFrom(d.offers),
          whatsapp: d.whatsapp ?? "",
          thankYouMessage: d.thankYouMessage ?? "",
        });
        setSeed({
          slug: r.slug,
          title: r.title,
          badge: d.badge ?? null,
          merchantName: d.merchantName,
          merchantMark: d.merchantMark,
          theme: d.theme,
          images: d.images,
          trust: d.trust,
          payments: d.payments,
          details: d.details,
          editorial: d.editorial ?? null,
          flags: d.flags,
          footerHtml: d.footerHtml,
          freeShipping: d.freeShipping,
          currencyCode: d.currencyCode,
          currencySymbol: d.currencySymbol ?? null,
          feeProfileId: d.feeProfileId ?? null,
          skus: d.skus,
          varieties: d.varieties,
          countries: [
            {
              id: r.countryId,
              name: r.countryName,
              code: r.countryCode,
              flagSvg: r.flagSvg ?? null,
              currencyCode: d.currencyCode,
            },
          ],
        });
        setPicked({
          id: r.productId,
          slug: "",
          title: r.productTitle,
          thumbnail: r.productThumbnail ?? null,
          badge: null,
          countryId: r.countryId,
          countryCode: r.countryCode,
          countryName: r.countryName,
          flagSvg: r.flagSvg ?? null,
          skuCount: d.skus.length,
          inStock: d.skus.some((x) => x.inStock),
          traderPrice: null,
          suggestedPrice: null,
          commission: null,
          priceOnRequest: false,
          hasMore: false,
        });
        setLoading(false);
      })
      .catch(() => {
        if (alive) {
          setLoadError(true);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [pageId]);

  /* ── new: the product wall ───────────────────────────────────────────────── */

  const runSearch = React.useCallback(
    (term: string, category: string, pageNo: number) => {
      setSearching(true);
      fetchLandingProducts({
        search: term.trim() || undefined,
        countryId: s.countryId ?? undefined,
        categoryId: category ? Number(category) : undefined,
        market,
        merchantId: isStaff ? merchantId : undefined,
        page: pageNo,
      })
        .then(setCards)
        .catch((e) => {
          showError(e);
          setCards([]);
        })
        .finally(() => setSearching(false));
    },
    [market, isStaff, merchantId, showError, s.countryId],
  );

  React.useEffect(() => {
    if (editing || seed) return;
    const id = setTimeout(() => runSearch(search, categoryFilter, page), 300);
    return () => clearTimeout(id);
  }, [editing, seed, search, categoryFilter, page, runSearch]);

  /** Picking a product composes the whole draft on the server and fills the form. */
  const pickProduct = async (card: CardData): Promise<void> => {
    setPicked(card);
    setSeeding(true);
    try {
      const x = await fetchLandingSeed({
        productId: card.id,
        countryId: card.countryId,
        market,
        locale,
        template,
        merchantId: isStaff ? merchantId : undefined,
      });
      setSeed(x);
      setCountryId(card.countryId);
      setSlug(x.slug);
      setTitle(x.title);
      setBadge(x.badge ?? "");
      setBrandName(s.name || x.merchantName);
      setBrandMark(s.mark || x.merchantMark);
      setImages(x.images);
      setSkus(x.skus);
      setContent({
        theme: x.theme,
        flags: x.flags,
        trust: x.trust,
        payments: x.payments,
        details: x.details,
        reviews: { score: "", count: "", items: [] },
        editorial: x.editorial ?? null,
        copy: {},
        footerText: htmlToText(x.footerHtml),
        offerEndsAt: "",
        freeShipping: x.freeShipping,
        offers: [],
        whatsapp: "",
        thankYouMessage: "",
      });
    } catch (e) {
      showError(e);
      setPicked(null);
    } finally {
      setSeeding(false);
    }
  };

  const changeProduct = (): void => {
    setSeed(null);
    setPicked(null);
    setContent(null);
    setSkus([]);
    setImages([]);
  };

  React.useEffect(() => {
    if (market !== "wholesale" || !countryId) return;
    fetchProfileFeePicks(countryId)
      .then((rows) => setFeeProfiles(rows.filter((r) => r.operation !== "dropshipping")))
      .catch(() => setFeeProfiles([]));
  }, [market, countryId]);

  /* ── validation ──────────────────────────────────────────────────────────── */

  const priceErrors = React.useMemo(() => {
    const out = new Map<string, string>();
    for (const x of skus) {
      const raw = x.price.trim();
      if (!raw) {
        out.set(x.skuId, t("lp.price.required"));
        continue;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) {
        out.set(x.skuId, t("lp.price.number"));
        continue;
      }
      if (x.floor && n < Number(x.floor)) {
        out.set(x.skuId, t("lp.price.floor").replace("{floor}", formatMoney(x.floor, currency)));
        continue;
      }
      const cmp = (x.compareAtPrice ?? "").trim();
      if (cmp && !(Number(cmp) > n)) out.set(x.skuId, t("lp.price.compare"));
    }
    return out;
  }, [skus, currency, t]);

  const valid =
    Boolean(seed) &&
    slug.trim().length >= 3 &&
    title.trim().length >= 3 &&
    images.length > 0 &&
    skus.length > 0 &&
    priceErrors.size === 0 &&
    (market !== "wholesale" || Boolean(feeProfileId)) &&
    Boolean(content) &&
    contentValid(content!, skus, t);

  /* ── save ────────────────────────────────────────────────────────────────── */

  const submit = async (publish: boolean): Promise<void> => {
    if (!seed || !picked || !countryId || !content) return;
    const reviews =
      content.reviews.items.length && content.reviews.score.trim()
        ? {
            score: content.reviews.score.trim(),
            count: content.reviews.count.trim() || String(content.reviews.items.length),
            items: content.reviews.items.map((r) => ({ name: r.name.trim(), text: r.text.trim() })),
          }
        : undefined;
    const copy = Object.fromEntries(
      Object.entries(content.copy).filter(([, v]) => typeof v === "string" && v.trim()),
    );
    setBusy(true);
    try {
      const row = await saveLandingPage({
        id: pageId,
        merchantId: isStaff ? merchantId : undefined,
        market,
        productId: picked.id,
        countryId,
        feeProfileId: feeProfileId ? Number(feeProfileId) : undefined,
        slug: slug.trim(),
        template,
        locale,
        title: title.trim(),
        badge: badge.trim() || undefined,
        merchantName: brandName.trim() || (s.name ?? ""),
        merchantMark: brandMark.trim() || brandName.trim().slice(0, 1),
        theme: content.theme,
        images: images.map((i) => ({ url: i.url, alt: i.alt })),
        trust: content.trust.map((x) => ({ icon: x.icon, title: x.title.trim(), sub: x.sub.trim() })),
        payments: content.payments.map((p) => ({ value: p.value, title: p.title, sub: p.sub, tag: p.tag ?? undefined })),
        details: content.details.map((d) => ({ icon: d.icon, title: d.title.trim(), html: d.html })),
        reviews,
        editorial: template === "editorial" ? (content.editorial ?? undefined) : undefined,
        flags: { ...content.flags, reviews: content.flags.reviews && Boolean(reviews) },
        copy: Object.keys(copy).length ? copy : undefined,
        footerHtml: textToHtml(content.footerText),
        offerEndsAt: localInputToIso(content.offerEndsAt),
        freeShipping: content.freeShipping,
        offers: content.offers.map((o) => ({
          qty: Number(o.qty),
          total: o.total.trim(),
          label: o.label.trim() || undefined,
        })),
        whatsapp: content.whatsapp.trim() || undefined,
        thankYouMessage: content.thankYouMessage.trim() || undefined,
        pixels,
        skus: skus.map((x) => ({
          skuId: x.skuId,
          price: x.price.trim(),
          compareAtPrice: x.compareAtPrice?.trim() || undefined,
          imageIndex: x.imageIndex ?? undefined,
        })),
        publish,
      });
      notify.success(
        row.status === "approved"
          ? row.hasDraftPending
            ? t("lp.draftSubmitted")
            : t("lp.published")
          : t("lp.sentToReview"),
      );
      onSaved();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  /* ── render ──────────────────────────────────────────────────────────────── */

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (loadError) return <ErrorState code={404} />;

  const markets: LandingMarket[] = ["dropshipping", "wholesale"];

  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-body)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("hub.prod.back")}
        </button>
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">
          {editing ? title || t("act.edit") : t("hub.products.add")}
        </h2>
        {!editing && seed ? (
          <button type="button" onClick={changeProduct} className="text-sm font-medium underline">
            {t("hub.prod.change")}
          </button>
        ) : null}
      </header>

      {!seed ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
              {t("hub.prod.pick")}
            </span>
            {markets.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={market === m}
                onClick={() => setMarket(m)}
                className={`h-8 rounded-full border px-3 text-sm font-medium ${
                  market === m ? "border-[var(--brand)] bg-[var(--brand)] text-white" : "border-[var(--border)]"
                }`}
              >
                {t(marketLabel(m, isStaff))}
              </button>
            ))}
          </div>
          {seeding ? (
            <div className="flex items-center justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <Step2Product
              t={t}
              search={search}
              onSearch={setSearch}
              categories={categories}
              categoryFilter={categoryFilter}
              onCategoryFilter={setCategoryFilter}
              searching={searching}
              cards={cards}
              picked={picked}
              onPick={(c) => void pickProduct(c)}
            />
          )}
          {!seeding && (page > 1 || cards[0]?.hasMore) && (
            <div className="flex items-center justify-center gap-3 text-sm">
              <button
                type="button"
                disabled={page === 1 || searching}
                onClick={() => setPage(page - 1)}
                aria-label="Previous page"
                className="rounded border px-3 py-1 disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              </button>
              <span>{page}</span>
              <button
                type="button"
                disabled={!cards[0]?.hasMore || searching}
                onClick={() => setPage(page + 1)}
                aria-label="Next page"
                className="rounded border px-3 py-1 disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4 rotate-180 rtl:rotate-0" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="grid items-start gap-3 lg:grid-cols-2">
            <div className="flex flex-col gap-3">
              {landingMode ? (
              <Panel title={t("lp.step.template")}>
                {content && seed ? (
                  <LiveTemplateGallery
                    t={t}
                    value={template}
                    onChange={setTemplate}
                    input={{
                      template,
                      locale,
                      seed,
                      slug,
                      title,
                      badge,
                      brandName,
                      brandMark,
                      images,
                      skus,
                      content,
                      whatsapp: content.whatsapp || s.whatsapp,
                    }}
                  />
                ) : null}
                {content ? <ThemeCovers t={t} content={content} setContent={setContent} /> : null}
              </Panel>
              ) : null}
              <Panel title={t("lp.field.title")}>
                <BasicsGrid
                  t={t}
                  title={title}
                  setTitle={setTitle}
                  slug={slug}
                  setSlug={setSlug}
                  badge={badge}
                  setBadge={setBadge}
                  market={market}
                  feeProfileId={feeProfileId}
                  setFeeProfileId={setFeeProfileId}
                  feeProfileOptions={market === "wholesale" ? feeProfiles : []}
                />
              </Panel>
              <Panel title={t("lp.price.title")}>
                <PriceRows t={t} skus={skus} setSkus={setSkus} priceErrors={priceErrors} currency={currency} />
              </Panel>
            </div>
            <div className="flex flex-col gap-3">
              <Panel title={t("lp.photos.title")}>
                <PhotoStrip t={t} images={images} setImages={setImages} title={title} />
              </Panel>
              {content ? (
                <>
                  <Panel title={t("lp.offers.title")}>
                    <OffersPanel t={t} content={content} setContent={setContent} skus={skus} currency={currency} />
                  </Panel>
                  <Panel title={t("lp.offer.title")}>
                    <DeliveryRow t={t} content={content} setContent={setContent} />
                  </Panel>
                  <Panel title={t("lp.details.title")}>
                    <FaqPanel t={t} content={content} setContent={setContent} />
                  </Panel>
                </>
              ) : null}
            </div>
          </div>
          <footer className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
            <Button size="sm" variant="outline" disabled={busy} onClick={onClose}>
              {t("act.cancel")}
            </Button>
            <Button size="sm" variant="outline" disabled={!content} onClick={openPreview}>
              {t("lp.act.preview")}
            </Button>
            {/* Full-access stores publish straight away; the rest send to review. */}
            {!trusted || !canPublish ? (
              <Button size="sm" variant="outline" loading={busy} disabled={!valid} onClick={() => void submit(false)}>
                {t("lp.act.sendToReview")}
              </Button>
            ) : null}
            {canPublish ? (
              <Button size="sm" loading={busy} disabled={!valid} onClick={() => void submit(true)}>
                {t("lp.act.publish")}
              </Button>
            ) : null}
          </footer>
          {previewing && seed && content ? (
            <LandingPreviewDialog
              t={t}
              onClose={() => setPreviewing(false)}
              storeDoc={landingMode ? undefined : storeDoc}
              input={{
                template,
                locale,
                seed,
                slug,
                title,
                badge,
                brandName,
                brandMark,
                images,
                skus,
                content,
                whatsapp: content.whatsapp || s.whatsapp,
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
