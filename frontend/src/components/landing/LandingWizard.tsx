"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Stepper } from "@/components/ui/Stepper";
import { SearchSelectField, TextField, controlClass } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { ErrorState } from "@/components/feedback/ErrorState";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { fetchUsers, type AdminUserRow } from "@/lib/api/admin";
import { fetchProfileFeePicks, type ProfileFeePick } from "@/lib/api/finance";
import { formatMoney } from "@/lib/api/wallet";
import {
  fetchLandingPage,
  fetchLandingProducts,
  fetchLandingSeed,
  marketLabel,
  saveLandingPage,
  fetchLandingPickerFilters,
  type LandingEditorSku,
  type LandingImage,
  type LandingLocale,
  type LandingMarket,
  type LandingPixel,
  type LandingProductCard as CardData,
  type LandingSeed,
  type LandingTemplate,
} from "@/lib/api/landing";
import { LandingProductCard } from "./LandingProductCard";
import { TemplateGallery } from "./TemplateGallery";
import { PixelEditor, pixelError } from "./PixelEditor";
import {
  ContentEditor,
  contentValid,
  htmlToText,
  isoToLocalInput,
  localInputToIso,
  offersFrom,
  textToHtml,
  type LandingContentState,
} from "./ContentEditor";

/**
 * Build a landing page, in five steps.
 *
 * The shell — header, full-width Stepper, a scrolling content pane, an
 * always-visible footer — is copied from `IntegrationWizard` on purpose: it is
 * the one other wizard in this dashboard, and two wizards that look different
 * from each other is a bug, not a style choice.
 *
 * Each step gates the next: the product picker needs the market, the seed
 * needs the product AND the template, the price rows need the country. The
 * Stepper is not clickable — jumping ahead would render a form with nothing
 * behind it.
 *
 * The seed (`landingPageSeed`) is fetched exactly once, when step 3 is
 * answered, and never again: it composes the whole draft on the server (copy
 * from the product, trust strip from the shipping lane, starting prices from
 * the margin profile), and re-fetching would throw away whatever the seller
 * has since typed.
 */

type Step = 0 | 1 | 2 | 3 | 4 | 5;

const TEMPLATE_KEY: Record<LandingTemplate, MessageKey> = {
  card: "lp.tpl.card",
  flyer: "lp.tpl.flyer",
  editorial: "lp.tpl.editorial",
  minimal: "lp.tpl.minimal",
};

const STEP_KEYS = [
  "lp.step.who",
  "lp.step.product",
  "lp.step.template",
  "lp.step.details",
  "lp.step.content",
  "lp.step.launch",
] as const satisfies readonly MessageKey[];

/** Step 2 is a wall of cards, not a paged table — capped hard so it never
 *  outgrows two rows on a normal screen. */
const PICKER_SHOWN = 18;

export function LandingWizard({ pageId }: { pageId?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  const grants = me?.permissions ?? [];
  const isStaff = grants.includes("landing-pages.viewAll");
  const mayPublish = grants.includes("landing-pages.publish");
  const editing = Boolean(pageId);

  const [step, setStep] = React.useState<Step>(0);
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(editing);
  const [loadError, setLoadError] = React.useState(false);

  // ── Step 1 ────────────────────────────────────────────────────────────────
  // 086 — staff arriving from a merchant's store get that merchant pre-picked.
  const [merchantId, setMerchantId] = React.useState(() =>
    typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("merchant") ?? ""),
  );
  const [market, setMarket] = React.useState<LandingMarket | "">("");
  const [merchants, setMerchants] = React.useState<AdminUserRow[]>([]);

  // ── Step 2 ────────────────────────────────────────────────────────────────
  const [search, setSearch] = React.useState("");
  const [countryFilter, setCountryFilter] = React.useState("");
  const [countries, setCountries] = React.useState<Array<{ id: number; name: string }>>([]);
  const [cards, setCards] = React.useState<CardData[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [picked, setPicked] = React.useState<CardData | null>(null);

  // ── Step 3 ────────────────────────────────────────────────────────────────
  const [template, setTemplate] = React.useState<LandingTemplate | null>(null);
  // The language of the OFFER (041): the ad and the confirmation call are in
  // it. Picked before the seed is fetched so the seeded copy arrives in it; an
  // edit keeps the page's own — this used to be hard-coded "ar", which turned
  // every edited English page Arabic on save.
  const [locale, setLocale] = React.useState<LandingLocale>("ar");

  // ── Step 5 (083) — content & offers ─────────────────────────────────────
  const [content, setContent] = React.useState<LandingContentState | null>(null);

  // ── Step 4 ────────────────────────────────────────────────────────────────
  const [seed, setSeed] = React.useState<LandingSeed | null>(null);
  const [seeding, setSeeding] = React.useState(false);
  const [countryId, setCountryId] = React.useState<number | null>(null);
  const [slug, setSlug] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [badge, setBadge] = React.useState("");
  const [brandName, setBrandName] = React.useState("");
  const [brandMark, setBrandMark] = React.useState("");
  const [images, setImages] = React.useState<LandingImage[]>([]);
  const [skus, setSkus] = React.useState<LandingEditorSku[]>([]);
  const [feeProfileId, setFeeProfileId] = React.useState("");
  const [feeProfiles, setFeeProfiles] = React.useState<ProfileFeePick[]>([]);

  // ── Step 5 ────────────────────────────────────────────────────────────────
  const [pixels, setPixels] = React.useState<LandingPixel[]>([]);

  const currency = seed?.currencyCode ?? picked?.suggestedPrice?.currencyCode ?? "";

  const showError = React.useCallback((e: unknown): void => {
    const { message, reference } = friendlyMessage(e);
    notify.error(message, { reference: reference ?? undefined });
  }, []);

  /* ── Reference data ─────────────────────────────────────────────────────── */

  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    // Seller-safe: the admin countries list needs countries.view (sellers lack it).
    fetchLandingPickerFilters()
      .then((f) => setCountries(f.countries))
      .catch((e) => {
        console.error("[landing-wizard] picker filters failed", e);
        setCountries([]);
      });
  }, []);

  React.useEffect(() => {
    if (!isStaff) return;
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    q.append("roleKeys", "merchant");
        q.append("roleKeys", "agency");
    fetchUsers(q).then((p) => setMerchants(p.rows)).catch(() => setMerchants([]));
  }, [isStaff]);

  /* ── Editing an existing page ───────────────────────────────────────────── */

  React.useEffect(() => {
    if (!pageId) return;
    let alive = true;
    fetchLandingPage(pageId)
      .then((d) => {
        if (!alive) return;
        const r = d.row;
        setMerchantId(r.merchantId ?? "");
        setMarket(r.market);
        setTemplate(r.template);
        setLocale(r.locale);
        setCountryId(r.countryId);
        // A pending edit's own slug, when there is one — `r.slug` always names
        // what is actually LIVE, and resuming an in-review edit from the live
        // value would silently drop whatever the seller last typed here.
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
          inStock: d.skus.some((s) => s.inStock),
          traderPrice: null,
          suggestedPrice: null,
          commission: null,
          priceOnRequest: false,
          hasMore: false,
        });
        // Straight to the content step — an edit is not a re-run of the
        // wizard. The market, product and template ARE the page; changing
        // them is a different page under the same URL.
        setStep(3);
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

  /* ── Step 2: the card wall ──────────────────────────────────────────────── */

  const runSearch = React.useCallback(
    (term: string, country: string) => {
      if (!market) return;
      setSearching(true);
      fetchLandingProducts({
        search: term.trim() || undefined,
        countryId: country ? Number(country) : undefined,
        market,
        merchantId: isStaff ? merchantId || undefined : undefined,
      })
        .then(setCards)
        .catch((e) => {
          showError(e);
          setCards([]);
        })
        .finally(() => setSearching(false));
    },
    [market, isStaff, merchantId, showError],
  );

  React.useEffect(() => {
    if (step !== 1 || !market) return;
    const id = setTimeout(() => runSearch(search, countryFilter), 300);
    return () => clearTimeout(id);
  }, [step, search, countryFilter, market, runSearch]);

  const shownCards = cards.slice(0, PICKER_SHOWN);

  /* ── Step 3 → 4: fetch the seed ─────────────────────────────────────────── */

  const goToDetails = async (): Promise<void> => {
    if (!picked || !template || !market) return;
    setSeeding(true);
    try {
      const s = await fetchLandingSeed({
        productId: picked.id,
        countryId: picked.countryId,
        market,
        locale,
        template,
        merchantId: isStaff ? merchantId : undefined,
      });
      setSeed(s);
      setCountryId(picked.countryId);
      setSlug(s.slug);
      setTitle(s.title);
      setBadge(s.badge ?? "");
      setBrandName(s.merchantName);
      setBrandMark(s.merchantMark);
      setImages(s.images);
      setSkus(s.skus);
      setContent({
        theme: s.theme,
        flags: s.flags,
        trust: s.trust,
        payments: s.payments,
        details: s.details,
        reviews: { score: "", count: "", items: [] },
        editorial: s.editorial ?? null,
        copy: {},
        footerText: htmlToText(s.footerHtml),
        offerEndsAt: "",
        freeShipping: s.freeShipping,
        offers: [],
        whatsapp: "",
        thankYouMessage: "",
      });
      setStep(3);
    } catch (e) {
      showError(e);
    } finally {
      setSeeding(false);
    }
  };

  /* ── Wholesale needs a price list ───────────────────────────────────────── */

  React.useEffect(() => {
    if (market !== "wholesale" || !countryId) return;
    fetchProfileFeePicks(countryId)
      .then((rows) => setFeeProfiles(rows.filter((r) => r.operation !== "dropshipping")))
      .catch(() => setFeeProfiles([]));
  }, [market, countryId]);

  const feeProfileOptions = market === "wholesale" ? feeProfiles : [];

  /* ── Gates ──────────────────────────────────────────────────────────────── */

  const step1Done = Boolean(market) && (!isStaff || Boolean(merchantId));
  const step2Done = Boolean(picked);
  const step3Done = Boolean(template);

  const priceErrors = React.useMemo(() => {
    const out = new Map<string, string>();
    for (const s of skus) {
      const raw = s.price.trim();
      if (!raw) {
        out.set(s.skuId, t("lp.price.required"));
        continue;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) {
        out.set(s.skuId, t("lp.price.number"));
        continue;
      }
      if (s.floor && n < Number(s.floor)) {
        out.set(s.skuId, t("lp.price.floor").replace("{floor}", formatMoney(s.floor, currency)));
        continue;
      }
      const cmp = (s.compareAtPrice ?? "").trim();
      if (cmp && !(Number(cmp) > n)) out.set(s.skuId, t("lp.price.compare"));
    }
    return out;
  }, [skus, currency, t]);

  const step4Done =
    Boolean(seed) &&
    slug.trim().length >= 3 &&
    title.trim().length >= 3 &&
    brandName.trim().length >= 2 &&
    images.length > 0 &&
    skus.length > 0 &&
    priceErrors.size === 0 &&
    (market !== "wholesale" || Boolean(feeProfileId));

  const stepContentDone = Boolean(content) && contentValid(content!, skus, t);
  const pixelErrors = pixels.map(pixelError).filter(Boolean);
  const step5Done = pixelErrors.length === 0 && stepContentDone;

  /* ── Save ───────────────────────────────────────────────────────────────── */

  const submit = async (publish: boolean): Promise<void> => {
    if (!seed || !template || !market || !picked || !countryId || !content) return;
    // Reviews ride only when the seller actually wrote some — an empty block
    // is "no reviews", never a 0-star rating.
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
        merchantName: brandName.trim(),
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
        skus: skus.map((s) => ({
          skuId: s.skuId,
          price: s.price.trim(),
          compareAtPrice: s.compareAtPrice?.trim() || undefined,
          imageIndex: s.imageIndex ?? undefined,
        })),
        publish,
      });
      // `row.status === "approved"` no longer means "just went live" — it can
      // mean "was already live, and this edit is now a pending draft on it"
      // (`hasDraftPending`). The three outcomes read differently to a seller.
      notify.success(
        row.status === "approved"
          ? row.hasDraftPending
            ? t("lp.draftSubmitted")
            : t("lp.published")
          : t("lp.sentToReview"),
      );
      router.push(returnHref());
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  /* ── Render ─────────────────────────────────────────────────────────────── */

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (loadError) return <ErrorState code={404} />;

  const steps = STEP_KEYS.map((k) => ({ label: t(k) }));

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">
          {editing ? title || t("act.edit") : t("act.addLandingPage")}
        </h1>
        <Link href={returnHref()} className="text-sm underline">
          {t("act.cancel")}
        </Link>
      </header>

      <Stepper steps={steps} current={step} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {step === 0 && (
          <Step1Who
            t={t}
            isStaff={isStaff}
            merchants={merchants}
            merchantId={merchantId}
            onMerchantId={(v) => {
              setMerchantId(v);
              setPicked(null);
              setCards([]);
            }}
            market={market}
            onMarket={(m) => {
              setMarket(m);
              setPicked(null);
              setCards([]);
            }}
          />
        )}

        {step === 1 && (
          <Step2Product
            t={t}
            search={search}
            onSearch={setSearch}
            countryFilter={countryFilter}
            onCountryFilter={setCountryFilter}
            countries={countries}
            searching={searching}
            cards={shownCards}
            picked={picked}
            onPick={setPicked}
          />
        )}

        {step === 2 && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                {t("lp.locale.title")}
              </span>
              {(["ar", "en"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={locale === l}
                  onClick={() => setLocale(l)}
                  className={`h-8 rounded-full border px-3 text-sm font-medium ${
                    locale === l
                      ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                      : "border-[var(--border)]"
                  }`}
                >
                  {l === "ar" ? "العربية" : "English"}
                </button>
              ))}
              <span className="text-xs text-[var(--text-muted)]">{t("lp.locale.offerHint")}</span>
            </div>
            <TemplateGallery
              value={template}
              onChange={setTemplate}
              thumbnail={picked?.thumbnail}
              title={picked?.title ?? ""}
            />
          </div>
        )}

        {step === 3 && seed && (
          <Step4Details
            t={t}
            skus={skus}
            setSkus={setSkus}
            priceErrors={priceErrors}
            currency={currency}
            slug={slug}
            setSlug={setSlug}
            title={title}
            setTitle={setTitle}
            badge={badge}
            setBadge={setBadge}
            brandName={brandName}
            setBrandName={setBrandName}
            brandMark={brandMark}
            setBrandMark={setBrandMark}
            images={images}
            setImages={setImages}
            market={market}
            feeProfileId={feeProfileId}
            setFeeProfileId={setFeeProfileId}
            feeProfileOptions={feeProfileOptions}
          />
        )}

        {step === 4 && seed && content && (
          <ContentEditor
            t={t}
            value={content}
            onChange={setContent}
            skus={skus}
            currency={currency}
            template={template}
            locale={locale}
          />
        )}

        {step === 5 && seed && (
          <Step5Launch
            t={t}
            pixels={pixels}
            setPixels={setPixels}
            title={title}
            slug={slug}
            images={images}
            market={market}
            isStaff={isStaff}
            countryName={
              seed.countries.find((c) => c.id === countryId)?.name ?? picked?.countryName ?? "—"
            }
            skus={skus}
            currency={currency}
            template={template}
          />
        )}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
        <Button
          size="sm"
          variant="outline"
          disabled={step === 0 || (editing && step === 3) || busy}
          onClick={() => setStep((s) => (s - 1) as Step)}
        >
          {t("act.back")}
        </Button>

        <div className="flex gap-2">
          {step < 5 ? (
            <Button
              size="sm"
              loading={seeding}
              disabled={
                (step === 0 && !step1Done) ||
                (step === 1 && !step2Done) ||
                (step === 2 && !step3Done) ||
                (step === 3 && !step4Done) ||
                (step === 4 && !stepContentDone)
              }
              onClick={() => {
                if (step === 2) {
                  void goToDetails();
                  return;
                }
                setStep((s) => (s + 1) as Step);
              }}
            >
              {t("act.continue")}
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                loading={busy}
                disabled={!step4Done || !step5Done}
                onClick={() => void submit(false)}
              >
                {t("lp.act.sendToReview")}
              </Button>
              {mayPublish ? (
                <Button size="sm" loading={busy} disabled={!step4Done || !step5Done} onClick={() => void submit(true)}>
                  {t("lp.act.publish")}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </footer>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 1 — Seller
 * ══════════════════════════════════════════════════════════════════════════
 * Merchant select (staff only) plus a single-select chip row for the market —
 * same visual language as the sale-type chips on the product form
 * (`components/product/OfferEditor.tsx`), not a pair of description cards.
 */

function Step1Who({
  t,
  isStaff,
  merchants,
  merchantId,
  onMerchantId,
  market,
  onMarket,
}: {
  t: (k: MessageKey) => string;
  isStaff: boolean;
  merchants: AdminUserRow[];
  merchantId: string;
  onMerchantId: (v: string) => void;
  market: LandingMarket | "";
  onMarket: (m: LandingMarket) => void;
}) {
  const options: LandingMarket[] = ["dropshipping", "wholesale"];
  return (
    <div className="flex max-w-xl flex-col gap-5">
      {isStaff && (
        <SearchSelectField
          label={t("col.merchant")}
          name="merchantId"
          required
          value={merchantId}
          onChange={onMerchantId}
          options={merchants.map((m) => ({ value: m.id, label: m.username ?? m.email }))}
          placeholder={t("lp.merchant.placeholder")}
        />
      )}

      <div>
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {t("lp.market.label")}
          <span className="ms-0.5 text-danger">*</span>
        </span>
        <div role="radiogroup" aria-label={t("lp.market.label")} className="flex flex-wrap gap-2">
          {options.map((m) => {
            const on = market === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onMarket(m)}
                className={[
                  "inline-flex items-center gap-2 rounded-[var(--radius-md)] border px-3.5 py-2",
                  "text-sm font-medium transition-colors",
                  on
                    ? "border-primary-500 bg-primary-500/10 text-[var(--text-strong)]"
                    : "border-[var(--border)] bg-transparent text-[var(--text)] hover:border-primary-300 hover:bg-[var(--surface-muted)]",
                ].join(" ")}
              >
                {t(marketLabel(m, isStaff))}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 2 — Product
 * ══════════════════════════════════════════════════════════════════════════
 * At most PICKER_SHOWN cards, up to six columns, no pagination — the grid
 * scrolls within the step's own pane, with the footer's Continue button
 * pinned outside it and always in view.
 */

export function Step2Product({
  t,
  search,
  onSearch,
  countryFilter,
  onCountryFilter,
  countries,
  categories,
  categoryFilter = "",
  onCategoryFilter,
  searching,
  cards,
  picked,
  onPick,
}: {
  t: (k: MessageKey) => string;
  search: string;
  onSearch: (v: string) => void;
  countryFilter?: string;
  onCountryFilter?: (v: string) => void;
  countries?: Array<{ id: number; name: string }>;
  /** Optional category filter (store product form). */
  categories?: Array<{ id: string; name: string }>;
  categoryFilter?: string;
  onCategoryFilter?: (v: string) => void;
  searching: boolean;
  cards: CardData[];
  picked: CardData | null;
  onPick: (c: CardData) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <input
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t("lp.search.placeholder")}
          className={controlClass(false, "flex-1")}
        />
        {onCountryFilter && countries ? (
        <div className="sm:w-56">
          <SearchSelectField
            label=""
            value={countryFilter ?? ""}
            onChange={onCountryFilter}
            options={[
              { value: "", label: t("lp.allCountries") },
              ...countries.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
            placeholder={t("lp.allCountries")}
          />
        </div>
        ) : null}
        {categories && onCategoryFilter ? (
          <div className="sm:w-56">
            <SearchSelectField
              label=""
              value={categoryFilter}
              onChange={onCategoryFilter}
              options={[
                { value: "", label: t("lp.allCategories") },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
              placeholder={t("lp.allCategories")}
            />
          </div>
        ) : null}
      </div>

      {searching ? (
        <div className="flex items-center justify-center py-16">
          <Spinner />
        </div>
      ) : cards.length === 0 ? (
        <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--text-body)]">
          {t("lp.noProducts")}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-6">
          {cards.map((c) => (
            <LandingProductCard
              key={`${c.id}-${c.countryId}`}
              product={c}
              selected={picked?.id === c.id && picked?.countryId === c.countryId}
              onSelect={() => onPick(c)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 4 — Your offer
 * ══════════════════════════════════════════════════════════════════════════ */

export function Step4Details({
  hideBrand = false,
  compact = false,
  t,
  skus,
  setSkus,
  priceErrors,
  currency,
  slug,
  setSlug,
  title,
  setTitle,
  badge,
  setBadge,
  brandName,
  setBrandName,
  brandMark,
  setBrandMark,
  images,
  setImages,
  market,
  feeProfileId,
  setFeeProfileId,
  feeProfileOptions,
}: {
  /** Store product form: the brand is the STORE's, not asked per product. */
  hideBrand?: boolean;
  /** Dense layout for the store product form: fewer rows, smaller gaps. */
  compact?: boolean;
  t: (k: MessageKey) => string;
  skus: LandingEditorSku[];
  setSkus: React.Dispatch<React.SetStateAction<LandingEditorSku[]>>;
  priceErrors: Map<string, string>;
  currency: string;
  slug: string;
  setSlug: (v: string) => void;
  title: string;
  setTitle: (v: string) => void;
  badge: string;
  setBadge: (v: string) => void;
  brandName: string;
  setBrandName: (v: string) => void;
  brandMark: string;
  setBrandMark: (v: string) => void;
  images: LandingImage[];
  setImages: React.Dispatch<React.SetStateAction<LandingImage[]>>;
  market: LandingMarket | "";
  feeProfileId: string;
  setFeeProfileId: (v: string) => void;
  feeProfileOptions: ProfileFeePick[];
}) {
  return (
    <div className={compact ? "flex flex-col gap-3" : "flex flex-col gap-5"}>
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {t("lp.price.title")}
        </h3>
        <div className="mt-2 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]">
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-muted)] text-xs uppercase tracking-wide text-[var(--text-body)]">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t("lp.price.variety")}</th>
                <th className="px-3 py-2 text-start font-semibold">{t("lp.price.sell")}</th>
                <th className="px-3 py-2 text-start font-semibold">{t("lp.price.was")}</th>
              </tr>
            </thead>
            <tbody>
              {skus.map((s, i) => {
                const err = priceErrors.get(s.skuId);
                return (
                  <tr key={s.skuId} className="border-t border-[var(--border)] align-top">
                    <td className="px-3 py-2 font-medium">{s.varietyLabel || t("lp.price.single")}</td>
                    <td className="px-3 py-2">
                      <input
                        inputMode="decimal"
                        value={s.price}
                        aria-invalid={err ? true : undefined}
                        onChange={(e) =>
                          setSkus((prev) => prev.map((p, j) => (j === i ? { ...p, price: e.target.value } : p)))
                        }
                        className={controlClass(Boolean(err))}
                      />
                      {err ? (
                        <span className="mt-1 block text-xs text-danger">{err}</span>
                      ) : s.suggestedMin ? (
                        <span className="mt-1 block text-xs text-[var(--text-body)]">
                          {t("lp.price.suggested").replace("{v}", formatMoney(s.suggestedMin, currency))}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        inputMode="decimal"
                        value={s.compareAtPrice ?? ""}
                        placeholder={t("lp.price.optional")}
                        onChange={(e) =>
                          setSkus((prev) => prev.map((p, j) => (j === i ? { ...p, compareAtPrice: e.target.value } : p)))
                        }
                        className={controlClass(false)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className={compact ? "grid gap-2.5 sm:grid-cols-3" : "grid gap-3 sm:grid-cols-2"}>
        <TextField label={t("lp.field.title")} name="title" required wide={!compact} maxLength={200} value={title} onChange={setTitle} />
        <TextField
          label={t("lp.field.slug")}
          name="slug"
          required
          maxLength={160}
          value={slug}
          onChange={(v) => setSlug(v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-"))}
          hint={`/lp/${slug || "…"}`}
        />
        <TextField label={t("lp.field.badge")} maxLength={60} value={badge} onChange={setBadge} />
        {hideBrand ? null : (
          <>
            <TextField
              label={t("lp.field.brand")}
              name="merchantName"
              required
              maxLength={120}
              value={brandName}
              onChange={(v) => {
                setBrandName(v);
                if (!brandMark) setBrandMark([...v.trim()][0] ?? "");
              }}
            />
            <TextField label={t("lp.field.mark")} maxLength={2} value={brandMark} onChange={setBrandMark} />
          </>
        )}

        {market === "wholesale" ? (
          <SearchSelectField
            label={t("lp.feeProfile.label")}
            name="feeProfileId"
            required
            value={feeProfileId}
            onChange={setFeeProfileId}
            options={feeProfileOptions.map((p) => ({ value: String(p.id), label: p.name }))}
            placeholder={t("lp.feeProfile.placeholder")}
          />
        ) : null}
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {t("lp.photos.title")}
        </h3>
        <div className={compact ? "mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6" : "mt-2 grid gap-3 sm:grid-cols-3 lg:grid-cols-4"}>
          {images.map((img, i) => (
            <div key={`${img.url}-${i}`} className="flex flex-col gap-1.5">
              <MediaInput
                label={i === 0 ? t("lp.photos.first") : `${t("lp.photos.n")} ${i + 1}`}
                folder="landing"
                value={img.url}
                onChange={(url) => setImages((prev) => prev.map((p, j) => (j === i ? { ...p, url } : p)))}
              />
              <button
                type="button"
                onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                className="self-start text-xs font-medium text-danger hover:underline"
              >
                {t("act.remove")}
              </button>
            </div>
          ))}
        </div>
        {images.length < 20 ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-2.5"
            onClick={() => setImages((prev) => [...prev, { url: "", alt: title, width: 0, height: 0 }])}
          >
            {t("lp.photos.add")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * STEP 5 — Tracking & launch
 * ══════════════════════════════════════════════════════════════════════════
 * The summary is plain content, not a boxed card: a heading and a definition
 * list, the same shape as everything else on this step.
 */

function Step5Launch({
  t,
  pixels,
  setPixels,
  isStaff,
  title,
  slug,
  images,
  market,
  countryName,
  skus,
  currency,
  template,
}: {
  t: (k: MessageKey) => string;
  pixels: LandingPixel[];
  setPixels: (next: LandingPixel[]) => void;
  isStaff: boolean;
  title: string;
  slug: string;
  images: LandingImage[];
  market: LandingMarket | "";
  countryName: string;
  skus: LandingEditorSku[];
  currency: string;
  template: LandingTemplate | null;
}) {
  const priceLine = skus
    .map((s) => s.price)
    .filter(Boolean)
    .map((p) => formatMoney(p, currency))
    .join(" · ");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {t("lp.pixels.title")}
        </h3>
        <PixelEditor value={pixels} onChange={setPixels} />
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {t("lp.summary.title")}
        </h3>
        <div className="mt-2 flex items-center gap-3">
          {images[0]?.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={images[0].url}
              alt=""
              className="h-14 w-14 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border)] object-cover"
            />
          ) : null}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="truncate text-xs text-[var(--text-body)]">/lp/{slug}</p>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:max-w-md">
          <SummaryRow label={t("col.template")} value={template ? t(TEMPLATE_KEY[template]) : "—"} />
          <SummaryRow label={t("col.market")} value={market ? t(marketLabel(market, isStaff)) : "—"} />
          <SummaryRow label={t("col.country")} value={countryName} />
          <SummaryRow label={t("lp.summary.price")} value={priceLine || "—"} />
          <SummaryRow label={t("lp.summary.varieties")} value={String(skus.length)} />
          <SummaryRow label={t("lp.summary.pixels")} value={pixels.length ? String(pixels.length) : t("lp.summary.none")} />
        </dl>
      </div>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-[var(--text-body)]">{label}</dt>
      <dd className="truncate text-end font-medium">{value}</dd>
    </>
  );
}

/**
 * 086 — where save/cancel go back to: `?back=` when it is a path on this
 * dashboard (staff came from a merchant's store), else the seller's own store.
 * Only a same-origin path is honoured — never an absolute or protocol-relative
 * URL, which would make this an open redirect.
 */
function returnHref(): string {
  if (typeof window === "undefined") return "/my-store?tab=products";
  const back = new URLSearchParams(window.location.search).get("back");
  return back && back.startsWith("/") && !back.startsWith("//") ? back : "/my-store?tab=products";
}
