"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Stepper } from "@/components/ui/Stepper";
import { VideoPopup } from "@/components/ui/VideoPopup";
import { TUTORIAL_VIDEOS } from "@/lib/tutorial-videos";
import { GoogleAccountPicker } from "@/components/integrations/GoogleAccountPicker";
import { useGoogleCallbackToast } from "@/components/integrations/useGoogleCallbackToast";
import { Input } from "@/components/ui/Input";
import {
  controlClass,
  SearchSelectField,
  SelectField,
  TextField,
} from "@/components/form/Field";
import { useI18n, type MessageKey, type Translate } from "@/lib/i18n";
import { type ProfileFeePick } from "@/lib/api/finance";
import { OPERATION_LABEL } from "@/components/finance/ProfileFeeForm";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { fetchOrderMarketers } from "@/lib/api/orders";

type MerchantOption = { id: string; label: string };
import { fetchCountryPicks, type CountryPick } from "@/lib/api/geo";
import { ErrorState } from "@/components/feedback/ErrorState";
import { notify } from "@/lib/notify";
import { generateAndCopy } from "@/lib/generateAndCopy";
import { friendlyMessage } from "@/lib/useResource";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  fetchIntegration,
  fetchIntegrationFeeProfiles,
  fetchSheetHeaders,
  isMappedType,
  isPushType,
  rotateIntegrationSecret,
  rotateIntegrationSigningSecret,
  saveIntegration,
  TYPE_LABEL,
  type IntegrationSku,
  type IntegrationMarket,
  type IntegrationType,
  type MappingLine,
} from "@/lib/api/integrations";
import { PlatformLogo } from "./PlatformLogo";
import { MappingEditor } from "./MappingEditor";
import { ProductScopePicker } from "./ProductScopePicker";
import { ShopifyVerifyDialog } from "./ShopifyVerifyDialog";

const TYPES: IntegrationType[] = ["shopify", "easy_order", "custom", "google_sheet", "lightfunnels"];

/** Platforms with a how-to video, shown on the step after picking one. */
const TYPE_VIDEO: Partial<Record<IntegrationType, string>> = {
  shopify: TUTORIAL_VIDEOS.shopify,
  google_sheet: TUTORIAL_VIDEOS.googleSheet,
};

/** Shopify's webhook signing secret: 64 hex characters (the server checks the same). */
const SHOPIFY_SECRET_RE = /^[0-9a-f]{64}$/i;

/** Fields that are locked once the connection exists — changing them breaks it. */
const LOCKED_ON_EDIT = "Locked after creation.";

export function IntegrationWizard({
  integrationId,
  initialType,
}: {
  integrationId?: string;
  /** Opened from "Add Integration" on a known platform: skip the platform step. */
  initialType?: IntegrationType;
}) {
  const { t, locale } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  const editing = Boolean(integrationId);
  // Staff (viewAll) and an agency (viewAgency) both pick the merchant the
  // connection is for; the server asserts the pick is inside the agency scope.
  const isAdmin = (me?.permissions ?? []).some(
    (p) => p === "integrations.viewAll" || p === "integrations.viewAgency",
  );

  const [step, setStep] = React.useState(initialType && !integrationId ? 1 : 0);
  const [type, setType] = React.useState<IntegrationType>(initialType ?? "shopify");
  // Whether the merchant has actually clicked a platform card — the grid must
  // start with nothing highlighted, "shopify" being index 0 is an accident of
  // array order, not a choice anyone made.
  const [typePicked, setTypePicked] = React.useState(editing || Boolean(initialType));
  const [label, setLabel] = React.useState("");
  const [market, setMarket] = React.useState<IntegrationMarket>("dropshipping");
  const [countryId, setCountryId] = React.useState("");
  const [userId, setUserId] = React.useState("");
  const [skuIds, setSkuIds] = React.useState<string[]>([]);
  /** false = all products. The server reads it off the list: empty = all. */
  const [specific, setSpecific] = React.useState(false);
  // The saved rows (title, code…) so the picker can label chips on edit.
  const [initialSkus, setInitialSkus] = React.useState<IntegrationSku[]>([]);
  // The fetched picks, tagged with the country+market they belong to so a
  // stale list from the previous scope is ignored rather than cleared in an
  // effect.
  const [feeProfiles, setFeeProfiles] = React.useState<{
    scope: string;
    rows: ProfileFeePick[];
  }>({ scope: "", rows: [] });
  // `null` = follow the auto-pick for the current market. A string (an id, or
  // "" for "none") = the operator chose it and we stop auto-selecting.
  const [feeChoice, setFeeChoice] = React.useState<string | null>(null);
  const [storeName, setStoreName] = React.useState("");
  const [storefrontUrl, setStorefrontUrl] = React.useState("");
  const [shopifyAppSecret, setShopifyAppSecret] = React.useState("");
  const [spreadsheetId, setSpreadsheetId] = React.useState("");
  const [sheetName, setSheetName] = React.useState("");
  // 048 — the reusable Google account this sheet reads through. "" = not linked.
  const [googleAccountId, setGoogleAccountId] = React.useState("");
  // Set (once) if the OAuth same-tab fallback lands with `?account=` on THIS
  // mount — see `useGoogleCallbackToast`. Marks that `googleAccountId` was
  // just authoritatively set from a fresh connect, so the (async, slower)
  // `fetchIntegration` load below must not clobber it with the persisted
  // value that predates the reconnect.
  const justLinkedAccountId = React.useRef<string | null>(null);
  useGoogleCallbackToast((id) => {
    justLinkedAccountId.current = id;
    setGoogleAccountId(id);
  });
  // 053 — row 1 of the linked sheet, once read: drives the mapping auto-fill
  // and the pre-save "can this account open this sheet?" check.
  const [sheetHeaders, setSheetHeaders] = React.useState<string[] | null>(null);
  const [sheetProbe, setSheetProbe] = React.useState<
    { ok: boolean; msg: string } | null
  >(null);
  const [probing, setProbing] = React.useState(false);
  const [mapping, setMapping] = React.useState<{
    fields: MappingLine[];
    products: MappingLine[];
    extras: MappingLine[];
  } | null>(null);

  const [countries, setCountries] = React.useState<CountryPick[]>([]);
  const [merchants, setMerchants] = React.useState<MerchantOption[]>([]);
  const [searchingMerchants, setSearchingMerchants] = React.useState(false);
  const [merchantLabel, setMerchantLabel] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(editing);
  const [loadError, setLoadError] = React.useState(false);
  const [webhookUrl, setWebhookUrl] = React.useState<string | null>(null);
  // The endpoint WITHOUT its secret token, loaded on edit so a merchant who
  // forgot the URL can at least see and copy the path. The full credential is
  // unrecoverable by design (only its hash is stored) — Regenerate is the one
  // way to get a working URL back.
  const [webhookPath, setWebhookPath] = React.useState<string | null>(null);
  const [hasSigning, setHasSigning] = React.useState(false);
  // Set once this session creates the row, so the inline field can call
  // rotate on further clicks instead of create again.
  const [createdId, setCreatedId] = React.useState<string | null>(null);
  const [generating, setGenerating] = React.useState(false);
  // The draft id being checked live; the dialog exists only while this is set.
  const [verifyingId, setVerifyingId] = React.useState<string | null>(null);
  // A new Shopify connection does not exist until Shopify's test passes.
  const needsVerify = type === "shopify" && !integrationId;

  React.useEffect(() => {
    fetchCountryPicks().then(setCountries).catch(() => setCountries([]));
  }, []);

  // 50 merchants on open; typing (debounced 200ms in the field) re-queries the
  // server, which matches by id/name/username and serves from its 5m cache.
  // The list is unbounded, so it is never preloaded whole.
  const searchMerchants = React.useCallback((q: string) => {
    setSearchingMerchants(true);
    fetchOrderMarketers(q, 50)
      .then((r) => setMerchants(r))
      .catch(() => setMerchants([]))
      .finally(() => setSearchingMerchants(false));
  }, []);

  React.useEffect(() => {
    if (!isAdmin) return;
    searchMerchants("");
  }, [isAdmin, searchMerchants]);

  React.useEffect(() => {
    if (!integrationId) return;
    let alive = true;
    fetchIntegration(integrationId)
      .then((d) => {
        if (!alive) return;
        const r = d.integration;
        // Mark this scope as already-current BEFORE the country/market state
        // lands. Otherwise the scope-change effect below sees "country went
        // from empty to X", takes it for the user switching scope, and wipes
        // the products loaded from the server — which the next Save then
        // persists as an empty selection.
        lastScope.current = `${r.countryId}:${r.market}`;
        setType(r.type);
        setTypePicked(true);
        setLabel(r.label ?? "");
        setMarket(r.market);
        setCountryId(String(r.countryId));
        setUserId(r.userId);
        // Digits-only search is an exact id match server-side.
        fetchOrderMarketers(String(r.userId), 1)
          .then((m) => alive && setMerchantLabel(m[0]?.label ?? `#${r.userId}`))
          .catch(() => alive && setMerchantLabel(`#${r.userId}`));
        setSkuIds(d.products.map((p) => p.skuId));
        setSpecific(d.products.length > 0);
        setInitialSkus(d.products);
        // Editing: the stored choice wins, never an auto-pick. `""` = the
        // connection was deliberately saved without one.
        setFeeChoice(r.feeProfileId ? String(r.feeProfileId) : "");
        setStoreName(r.target.storeName ?? "");
        setStorefrontUrl(r.target.storefrontUrl ?? "");
        setWebhookPath(r.webhookPath ?? null);
        setHasSigning(Boolean(r.target.hasSigningSecret));
        setSpreadsheetId(r.target.spreadsheetId ?? "");
        setSheetName(r.target.sheetName ?? "");
        // A same-tab OAuth fallback landing on this exact mount already set
        // (and owns) the account id — it is fresher than whatever this
        // integration had saved before the reconnect. Only fall back to the
        // persisted value when no such reconnect happened this mount.
        setGoogleAccountId(
          justLinkedAccountId.current ?? (r.target.googleAccountId ?? ""),
        );
        setMapping(d.mapping ?? null);
        setStep(1);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setLoadError(true);
        setLoading(false);
      });
    return () => { alive = false; };
  }, [integrationId]);

  // Country/market define the legal SKU set, so changing either drops the
  // selection rather than sending ids the server will refuse.
  const scope = `${countryId}:${market}`;
  const lastScope = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (lastScope.current !== null && lastScope.current !== scope) setSkuIds([]);
    lastScope.current = scope;
  }, [scope]);

  // Fee profiles are a per-country, per-market price list, so the picker's
  // option set follows both. The server (`integrationFeeProfiles`) already
  // market-filters AND drops the private profiles for a non-staff caller —
  // this just fetches for the current scope. Only `.then` touches state.
  React.useEffect(() => {
    if (!countryId) return;
    let alive = true;
    fetchIntegrationFeeProfiles(market, Number(countryId))
      .then((rows) => {
        if (alive) setFeeProfiles({ scope, rows });
      })
      .catch(() => {
        if (alive) setFeeProfiles({ scope, rows: [] });
      });
    return () => { alive = false; };
  }, [countryId, market, scope]);

  // The server already scoped the list to this market; the client filter is a
  // belt-and-braces guard against a row from the previous scope still in state
  // for one render. A drop-shipping connection bills against drop-shipping
  // profiles ONLY, a services one against every other operation.
  const visibleFeeProfiles = React.useMemo(() => {
    const rows = feeProfiles.scope === scope ? feeProfiles.rows : [];
    return market === "dropshipping"
      ? rows.filter((p) => p.operation === "dropshipping")
      : rows.filter((p) => p.operation !== "dropshipping");
  }, [feeProfiles, scope, market]);

  // The standard price list for this market — the drop-shipping bundle for a
  // drop-shipping connection, full operation for a services one.
  const autoFeeProfileId = React.useMemo(() => {
    const wantOp = market === "dropshipping" ? "dropshipping" : "full_operation";
    return (
      visibleFeeProfiles.find((p) => p.public && p.operation === wantOp)?.id ?? ""
    );
  }, [visibleFeeProfiles, market]);

  // A drop-shipping connection's price list is NOT a choice — it is the
  // country's drop-shipping bundle, forced and locked (migration 051). The
  // operator only chooses for a services connection, where several operations
  // are in play.
  //
  // 098: it is a choice ONLY when there is something to choose — staff are also
  // offered the country's PRIVATE drop-shipping profiles (negotiated per client:
  // call centre and/or logistics switched off, custom fees). The default stays
  // preselected, so nothing changes unless an admin deliberately picks one. A
  // merchant is only ever sent the public default, so for them it stays locked.
  const dropMarket = market === "dropshipping";
  const feeLocked = dropMarket && visibleFeeProfiles.length <= 1;

  // DERIVED, not an effect: a hand-picked profile stands only while it is still
  // visible (country/market may have changed under it).
  //
  // The fee profile is MANDATORY (migration 051) — every inbound order is
  // classified by operation from it. Locked market → always the auto pick.
  // Services → the hand pick while it is still valid, else the auto pick, else
  // "" which `submit()` refuses.
  const feeProfileId = feeLocked
    ? autoFeeProfileId
    : feeChoice === null
      ? autoFeeProfileId
      : visibleFeeProfiles.some((p) => p.id === feeChoice)
        ? feeChoice
        : "";

  const onFeeProfileChange = (v: string): void => setFeeChoice(v);

  const feeProfileError = dropMarket
    ? "This country has no drop-shipping price list yet — create one before adding the integration."
    : "Pick a profile fee for this connection.";

  /**
   * Read row 1 of the linked sheet. This IS the pre-save test — it proves the
   * account still has access and the tab resolves — and it feeds the column
   * auto-fill. Safe to call as often as wanted; bounded server-side.
   */
  const probeSheet = React.useCallback(
    async (announce: boolean): Promise<void> => {
      if (!googleAccountId || !spreadsheetId.trim()) {
        if (announce) {
          notify.error("Link a Google account and paste the sheet link first.");
        }
        return;
      }
      setProbing(true);
      try {
        const r = await fetchSheetHeaders({
          googleAccountId,
          spreadsheetId: spreadsheetId.trim(),
          sheetName: sheetName.trim() || null,
        });
        setSheetHeaders(r.headers);
        setSheetProbe({
          ok: true,
          msg: `Sheet opened — ${r.headers.length} column${
            r.headers.length === 1 ? "" : "s"
          }, ${r.dataRows}+ data row${r.dataRows === 1 ? "" : "s"}. Columns auto-filled below; check them.`,
        });
      } catch (e) {
        setSheetHeaders(null);
        setSheetProbe({ ok: false, msg: friendlyMessage(e).message });
      } finally {
        setProbing(false);
      }
    },
    [googleAccountId, spreadsheetId, sheetName],
  );

  // Auto-probe once the account + link are both set — quietly, so a transient
  // error just leaves the manual button. Keyed by the inputs so re-linking or
  // editing the URL re-checks.
  const probedSig = React.useRef<string>("");
  React.useEffect(() => {
    if (type !== "google_sheet") return;
    if (!googleAccountId || !spreadsheetId.trim()) return;
    const sig = `${googleAccountId}|${spreadsheetId.trim()}|${sheetName.trim()}`;
    if (probedSig.current === sig) return;
    probedSig.current = sig;
    const id = window.setTimeout(() => void probeSheet(false), 400);
    return () => window.clearTimeout(id);
  }, [type, googleAccountId, spreadsheetId, sheetName, probeSheet]);

  // Lightfunnels is created by installing its app, not by this form: the install endpoint sends
  // the merchant to the consent screen and back to /lightfunnels/setup.
  const pickType = (next: IntegrationType): void => {
    if (next === "lightfunnels" && !editing) {
      window.location.assign("/api/integrations/lightfunnels/install");
      return;
    }
    setType(next);
    setTypePicked(true);
    if (!editing) window.setTimeout(() => setStep(1), 500);
  };

  /**
   * The webhook field's own action — generate a fresh URL, as many times as
   * wanted, with none of the form's required-field checks. It needs only
   * what the earlier steps already forced (platform, country, merchant): the
   * Next buttons on steps 1–2 cannot be reached without those, so re-checking
   * them here would just be distrusting state this component already owns.
   *
   * First click creates the row — the backend issues a secret automatically
   * on every push-type create, there is no "create without a webhook" — so
   * an empty Note AND an empty Store name (the one field the DB genuinely
   * won't let through empty, see `fallbackStoreName` below) are backfilled
   * with placeholders rather than blocked; whatever the merchant actually
   * types is what Save persists over them. Every click after the first
   * rotates the same row's secret, invalidating whichever URL was showing
   * before. Nothing here is the record's final state — Save is.
   */
  const handleGenerate = async (): Promise<void> => {
    setGenerating(true);
    try {
      // Editing an existing row, or one this session already created: there is
      // nothing to create, only a secret to rotate. The old URL stops working
      // the moment this returns — that is the trade for the URL being
      // unrecoverable otherwise.
      const rotateId = integrationId ?? createdId;
      if (rotateId) {
        const res = await generateAndCopy(rotateIntegrationSecret(rotateId), (r) => r.webhookUrl);
        setWebhookUrl(res.webhookUrl);
        notify.success("New webhook URL generated — the old one stopped working.");
      } else {
        // Push types have a NOT NULL store_name column on their platform
        // table (integrations.service.ts, upsertTarget) — a real DB
        // constraint, not a frontend nicety, so it can't simply be skipped.
        // Backfilled the same way as the label: Save is what makes the
        // merchant's own value stick.
        // Fee profile is the one required field the earlier steps do NOT
        // force, and "this country has no drop-shipping price list" is a real
        // dead end — check it here too (051).
        if (!feeProfileId) {
          notify.error(feeProfileError);
          setGenerating(false);
          return;
        }
        const fallbackStoreName = `${t(TYPE_LABEL[type])} store`;
        const res = await generateAndCopy(saveIntegration({
          label: label.trim() || undefined,
          type,
          market,
          countryId: Number(countryId),
          feeProfileId: Number(feeProfileId),
          userId: isAdmin && userId ? userId : undefined,
          storeName: storeName.trim() || fallbackStoreName,
          storefrontUrl: storefrontUrl.trim() || undefined,
          shopifyAppSecret: type === "shopify" ? shopifyAppSecret.trim() || undefined : undefined,
          // "custom" is both a push type (has a webhook) and a mapped type
          // (needs a field mapping) — the two are unrelated but overlap here.
          // Omitting this made the backend see NO mapping at all and refuse
          // with a blanket "needs its mapping" instead of naming the actual
          // missing field; sending what's already on screen (seeded blank by
          // MappingEditor) gets the real, specific error back.
          mapping:
            isMappedType(type) && mapping
              ? {
                  fields: mapping.fields.map((l) => ({ key: l.key, parameter: l.parameter })),
                  products: mapping.products.map((l) => ({ key: l.key, parameter: l.parameter })),
                  extras: mapping.extras.map((l) => ({ key: l.key, parameter: l.parameter })),
                }
              : undefined,
        }), (r) => r.webhookUrl);
        setCreatedId(res.id);
        setWebhookUrl(res.webhookUrl);
        notify.success("Webhook generated. Copy it whenever you're ready.");
      }
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setGenerating(false);
    }
  };

  /**
   * The actual submit — the only action that persists label, store fields,
   * mapping and the product scope. Independent of the webhook field above:
   * whether or not a URL was ever generated, this is what makes the rest of
   * the form real.
   *
   * One edge case the backend forces on us: a push-type integration that has
   * NEVER been created yet (merchant skipped the Generate button entirely)
   * still gets a secret issued the moment this creates the row — that value
   * can never be shown again, so if the response carries one, we stay put
   * and reveal it exactly like Generate would, instead of navigating away
   * with an unrecoverable secret the merchant never saw.
   */
  const submit = async (): Promise<void> => {
    if (isAdmin && !userId) {
      notify.error("Pick which merchant this connection belongs to.");
      return;
    }
    if (!countryId) {
      notify.error("Pick a country.");
      return;
    }
    if (!feeProfileId) {
      notify.error(feeProfileError);
      return;
    }
    if (type !== "google_sheet" && !storeName.trim()) {
      notify.error("Store name is required.");
      return;
    }
    if (type === "google_sheet" && !spreadsheetId.trim()) {
      notify.error("Sheet link is required.");
      return;
    }
    if (type === "google_sheet" && !googleAccountId) {
      notify.error("Link a Google account so the sheet can be read.");
      return;
    }
    if (isMappedType(type) && !mapping) {
      notify.error("Fill in the schema below.");
      return;
    }

    const secret = shopifyAppSecret.trim();
    if (type === "shopify" && secret && !SHOPIFY_SECRET_RE.test(secret)) {
      notify.error("The signing secret must be the 64-character value from Shopify.");
      return;
    }
    // A draft already has a saved secret, but the check must run against what is on screen.
    if (needsVerify && createdId && !secret) {
      notify.error("Enter Shopify app secret first");
      return;
    }
    if (specific && skuIds.length === 0) {
      notify.error("Pick at least one product.");
      return;
    }

    setBusy(true);
    try {
      const res = await generateAndCopy(saveIntegration({
        id: integrationId ?? createdId ?? undefined,
        label: label.trim() || undefined,
        type,
        market,
        countryId: Number(countryId),
        feeProfileId: Number(feeProfileId),
        userId: isAdmin && userId ? userId : undefined,
        storeName: storeName.trim() || undefined,
        storefrontUrl: storefrontUrl.trim() || undefined,
        shopifyAppSecret: type === "shopify" ? shopifyAppSecret.trim() || undefined : undefined,
        spreadsheetId: type === "google_sheet" ? spreadsheetId.trim() || undefined : undefined,
        sheetName: type === "google_sheet" ? sheetName.trim() || undefined : undefined,
        // Always sent for a sheet (even "" to unlink); omitted for other types
        // so a partial edit never touches the link. Backend validates ownership.
        googleAccountId: type === "google_sheet" ? googleAccountId : undefined,
        mapping:
          isMappedType(type) && mapping
            ? {
                fields: mapping.fields.map((l) => ({ key: l.key, parameter: l.parameter })),
                products: mapping.products.map((l) => ({ key: l.key, parameter: l.parameter })),
                extras: mapping.extras.map((l) => ({ key: l.key, parameter: l.parameter })),
              }
            : undefined,
        skuIds: specific ? skuIds : [],
      }), (r) => r.webhookUrl);

      if (res.webhookUrl) {
        setCreatedId(res.id);
        setWebhookUrl(res.webhookUrl);
        notify.success(
          needsVerify
            ? "Webhook URL copied. Paste it into Shopify, add the signing secret here, then press Add Integration."
            : "Integration created. Copy your webhook before leaving this page.",
        );
        return;
      }

      if (needsVerify && createdId) {
        setVerifyingId(createdId);
        return;
      }

      notify.success(editing || createdId ? "Saved." : "Integration created.");
      router.push("/integrations");
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <ErrorState code={404} />;
  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner />
      </div>
    );
  }

  const steps = [{ label: "Platform" }, { label: "Products" }, { label: "Setup" }];

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">
          {editing ? label || "Edit integration" : t("act.addIntegration")}
        </h1>
        <Link href="/integrations" className="text-sm underline">
          {t("common.cancel")}
        </Link>
      </header>

      {/* Once per device for the whole page, whichever type is picked. */}
      <VideoPopup
        videoId={!editing && step === 1 ? TYPE_VIDEO[type] : undefined}
        onceKey="integration"
      />

      <Stepper steps={steps} current={step} onStepClick={editing ? setStep : undefined} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {step === 0 && (
          <StepPlatform
            types={TYPES}
            value={type}
            picked={typePicked}
            onPick={pickType}
            locked={editing}
            t={t}
          />
        )}

        {step === 1 && (
          <section className="grid gap-4 sm:grid-cols-2">
            {isAdmin && (
              <SearchSelectField
                label="Merchant"
                name="userId"
                required
                invalid={false}
                value={userId}
                onChange={(v) => {
                  setUserId(v);
                  setMerchantLabel(merchants.find((m) => m.id === v)?.label ?? "");
                }}
                onSearch={searchMerchants}
                searching={searchingMerchants}
                selectedLabel={merchantLabel}
                disabled={editing}
                hint={editing ? LOCKED_ON_EDIT : "Which merchant this connection sells for."}
                options={merchants.map((m) => ({ value: m.id, label: m.label }))}
              />
            )}
            <SearchSelectField
              label={t("col.country")}
              name="countryId"
              required
              invalid={false}
              value={countryId}
              onChange={setCountryId}
              disabled={editing}
              hint={editing ? LOCKED_ON_EDIT : undefined}
              options={countries.map((c) => ({
                value: String(c.id),
                label: locale === "ar" ? c.nameAr : c.nameEn,
              }))}
            />

            <div className="sm:col-span-2">
              <ProductScopePicker
                countryId={countryId ? Number(countryId) : null}
                market={market}
                onMarketChange={setMarket}
                marketLocked={editing}
                userId={isAdmin && userId ? userId : undefined}
                specific={specific}
                onSpecificChange={setSpecific}
                value={skuIds}
                onChange={setSkuIds}
                initialRows={initialSkus}
              />
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label={t("col.platform")}
                name="type"
                required
                invalid={false}
                value={type}
                onChange={(v) => setType(v as IntegrationType)}
                disabled={editing}
                hint={editing ? LOCKED_ON_EDIT : undefined}
                options={(editing ? TYPES : TYPES.filter((v) => v !== "lightfunnels")).map(
                  (v) => ({ value: v, label: t(TYPE_LABEL[v]) }),
                )}
              />
              {type === "google_sheet" && (
                <div>
                  <ProfileFeePicker
                    profiles={visibleFeeProfiles}
                    value={feeProfileId}
                    onChange={onFeeProfileChange}
                    countryChosen={Boolean(countryId)}
                    locked={feeLocked}
                    t={t}
                  />
                </div>
              )}
            </div>

            <SetupFields
              type={type}
              storeName={storeName}
              setStoreName={setStoreName}
              storefrontUrl={storefrontUrl}
              setStorefrontUrl={setStorefrontUrl}
              shopifyAppSecret={shopifyAppSecret}
              setShopifyAppSecret={setShopifyAppSecret}
              spreadsheetId={spreadsheetId}
              setSpreadsheetId={setSpreadsheetId}
              sheetName={sheetName}
              setSheetName={setSheetName}
              googleAccountId={googleAccountId}
              setGoogleAccountId={setGoogleAccountId}
              googleReturnTo={
                editing
                  ? `/integrations/${integrationId}/edit`
                  : "/integrations/create"
              }
              webhookUrl={webhookUrl}
              webhookPath={webhookPath}
              signingId={integrationId ?? createdId ?? null}
              hasSigning={hasSigning}
              onSigningGenerated={() => setHasSigning(true)}
              generating={generating}
              onGenerate={() => void handleGenerate()}
              feeProfiles={visibleFeeProfiles}
              feeProfileId={feeProfileId}
              onFeeProfileChange={onFeeProfileChange}
              feeLocked={feeLocked}
              countryChosen={Boolean(countryId)}
              probing={probing}
              onProbeSheet={() => void probeSheet(true)}
              sheetProbe={sheetProbe}
              t={t}
            />

            {isMappedType(type) && (
              <MappingEditor
                value={mapping}
                onChange={setMapping}
                typeLabel={t(TYPE_LABEL[type])}
                detectedHeaders={type === "google_sheet" ? sheetHeaders : null}
                isGoogleSheet={type === "google_sheet"}
                endpoint={webhookPath ?? (webhookUrl ? webhookUrl.split("?")[0] : null)}
                signed={hasSigning}
                sampleSku={initialSkus?.[0]?.code ?? null}
              />
            )}
          </section>
        )}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
        <Button
          size="sm"
          variant="outline"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0 || busy}
        >
          Back
        </Button>

        {step < 2 ? (
          <Button
            size="sm"
            variant="primary"
            onClick={() => setStep((s) => s + 1)}
            disabled={
              (step === 0 && !typePicked) ||
              (step === 1 && (!countryId || (isAdmin && !userId) || (specific && skuIds.length === 0)))
            }
          >
            Next
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => void submit()} disabled={busy}>
            {busy && <Spinner />}
            {needsVerify ? t("act.addIntegration") : t("common.save")}
          </Button>
        )}
      </footer>

      {verifyingId && (
        <ShopifyVerifyDialog
          id={verifyingId}
          onClose={() => setVerifyingId(null)}
          onTimeout={() => {
            setVerifyingId(null);
            notify.error("Time out: no valid test arrived in 60 seconds. Press Add Integration to try again.");
          }}
          onVerified={() => {
            setVerifyingId(null);
            notify.success("Verified. Your Shopify store is connected.");
            router.push("/integrations");
          }}
        />
      )}
    </div>
  );
}

/**
 * Step 1 — platform cards.
 *
 * One row on desktop (4×1), 2×2 on tablet AND phones —
 * `grid-cols-2 lg:grid-cols-4` reflows the same four cards instead of
 * shrinking one fixed layout down. `aspect-square` keeps each card a square at
 * every column count, and the container width is capped per breakpoint so a
 * 4-wide row doesn't stretch into oversized tiles on an ultrawide monitor.
 *
 * The outer wrapper uses `min-h-full` + `m-auto` on the grid (NOT
 * `h-full justify-center`): in a scroll container, `justify-content: center`
 * clips the overflow at BOTH ends, so when the four squares are taller than
 * the viewport the first card scrolls off the top and can never be reached.
 * `m-auto` centres the grid when it fits and lets it grow downward — still
 * scrollable — when it doesn't.
 */
function StepPlatform({
  types,
  value,
  picked,
  onPick,
  locked,
  t,
}: {
  types: IntegrationType[];
  value: IntegrationType;
  picked: boolean;
  onPick: (t: IntegrationType) => void;
  locked: boolean;
  t: (k: MessageKey) => string;
}) {
  return (
    <div className="flex min-h-full flex-col items-center py-4">
      <div className="m-auto grid w-full max-w-sm grid-cols-2 gap-3 sm:max-w-lg sm:gap-4 lg:max-w-5xl lg:grid-cols-5">
        {types.map((type) => {
          const on = picked && value === type;
          return (
            <button
              key={type}
              type="button"
              disabled={locked}
              onClick={() => onPick(type)}
              aria-pressed={on}
              className={`group relative flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border-2 bg-[var(--surface)] p-5 shadow-sm transition-all duration-200 ${
                on
                  ? "border-[var(--accent)] bg-[var(--surface-2)] shadow-[0_10px_28px_rgba(255,182,66,0.22)]"
                  : "border-[var(--border)] hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-md"
              } ${locked ? "cursor-not-allowed opacity-60 hover:translate-y-0 hover:shadow-sm" : ""}`}
            >
              {on && (
                <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--accent)] text-primary-950">
                  <svg width="11" height="11" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                  </svg>
                </span>
              )}
              <span
                className={`grid h-16 w-16 place-items-center rounded-xl transition-transform duration-200 ${
                  locked ? "" : "group-hover:scale-105"
                } ${on ? "bg-[var(--surface)]" : "bg-[var(--surface-2)]"}`}
              >
                <PlatformLogo type={type} className="h-10 w-10" />
              </span>
              <span className="text-sm font-semibold">{t(TYPE_LABEL[type])}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Step 3 — the fields that differ per platform. */
function SetupFields({
  type,
  storeName,
  setStoreName,
  storefrontUrl,
  setStorefrontUrl,
  shopifyAppSecret,
  setShopifyAppSecret,
  spreadsheetId,
  setSpreadsheetId,
  sheetName,
  setSheetName,
  googleAccountId,
  setGoogleAccountId,
  googleReturnTo,
  webhookUrl,
  webhookPath,
  signingId,
  hasSigning,
  onSigningGenerated,
  generating,
  onGenerate,
  feeProfiles,
  feeProfileId,
  onFeeProfileChange,
  feeLocked,
  countryChosen,
  probing,
  onProbeSheet,
  sheetProbe,
  t,
}: {
  signingId: string | null;
  hasSigning: boolean;
  onSigningGenerated: () => void;
  type: IntegrationType;
  storeName: string;
  setStoreName: (v: string) => void;
  storefrontUrl: string;
  setStorefrontUrl: (v: string) => void;
  shopifyAppSecret: string;
  setShopifyAppSecret: (v: string) => void;
  spreadsheetId: string;
  setSpreadsheetId: (v: string) => void;
  sheetName: string;
  setSheetName: (v: string) => void;
  googleAccountId: string;
  setGoogleAccountId: (v: string) => void;
  googleReturnTo: string;
  webhookUrl: string | null;
  webhookPath: string | null;
  generating: boolean;
  onGenerate?: () => void;
  feeProfiles: ProfileFeePick[];
  feeProfileId: string;
  onFeeProfileChange: (v: string) => void;
  feeLocked: boolean;
  countryChosen: boolean;
  probing: boolean;
  onProbeSheet: () => void;
  sheetProbe: { ok: boolean; msg: string } | null;
  t: Translate;
}) {
  const profilePicker = (
    <ProfileFeePicker
      profiles={feeProfiles}
      value={feeProfileId}
      onChange={onFeeProfileChange}
      countryChosen={countryChosen}
      locked={feeLocked}
      t={t}
    />
  );

  if (type === "google_sheet") {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Sheet link"
            name="spreadsheetId"
            required
            invalid={false}
            value={spreadsheetId}
            onChange={setSpreadsheetId}
            placeholder="https://docs.google.com/spreadsheets/d/…"
          />
          <TextField
            label="Tab name"
            name="sheetName"
            required={false}
            invalid={false}
            value={sheetName}
            onChange={setSheetName}
            placeholder="Sheet1"
          />
        </div>
        <GoogleAccountPicker
          value={googleAccountId}
          onChange={setGoogleAccountId}
          returnTo={googleReturnTo}
          testButton={
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={probing}
              disabled={!googleAccountId || !spreadsheetId.trim() || probing}
              onClick={onProbeSheet}
            >
              {sheetProbe ? "Test again" : "Test integration"}
            </Button>
          }
        />
        {sheetProbe ? (
          <p
            className={`text-xs ${
              sheetProbe.ok ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--danger)]"
            }`}
          >
            {sheetProbe.ok ? "✓ " : "✕ "}
            {sheetProbe.msg}
          </p>
        ) : null}
        <p className="text-xs text-[var(--text-body)]">
          Nothing received through this connection yet.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {/* Lightfunnels webhooks are registered by us; rotating the URL would silently break them. */}
      {isPushType(type) && type !== "lightfunnels" && (
        <WebhookField
          url={webhookUrl}
          path={webhookPath}
          generating={generating}
          onGenerate={onGenerate}
        />
      )}
      {type === "custom" && <SigningField id={signingId} exists={hasSigning} onGenerated={onSigningGenerated} />}
      {profilePicker}
      <TextField
        label="Store name"
        name="storeName"
        required
        invalid={false}
        value={storeName}
        onChange={setStoreName}
        placeholder="Acme Store"
      />
      <TextField
        label="Store URL"
        name="storefrontUrl"
        required={false}
        invalid={false}
        value={storefrontUrl}
        onChange={setStorefrontUrl}
        placeholder="https://acme.com"
      />
      {type === "shopify" && (
        <TextField
          label="Shopify app secret"
          name="shopifyAppSecret"
          required
          invalid={Boolean(shopifyAppSecret.trim()) && !SHOPIFY_SECRET_RE.test(shopifyAppSecret.trim())}
          error={
            shopifyAppSecret.trim() && !SHOPIFY_SECRET_RE.test(shopifyAppSecret.trim())
              ? "Must be 64 characters: digits and letters a-f."
              : undefined
          }
          value={shopifyAppSecret}
          onChange={setShopifyAppSecret}
          placeholder="8f22fd24be..."
        />
      )}
    </div>
  );
}

const ClipboardIcon = (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="6" y="4" width="8" height="3" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <path
      d="M6 5.5H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 17.5h10a1.5 1.5 0 0 0 1.5-1.5V7A1.5 1.5 0 0 0 15 5.5h-1"
      stroke="currentColor"
      strokeWidth="1.5"
    />
  </svg>
);

const CheckIcon = (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
  </svg>
);

/**
 * The webhook URL — one field, not a submit action.
 *
 * Generate/Regenerate is the SAME button regardless of how many times it has
 * already been clicked: first click creates the row and issues a secret,
 * every click after that rotates it. None of it requires the rest of the
 * form to be valid — see `handleGenerate` on why. Copy sits right beside it,
 * disabled until there is something to copy. Nothing here submits the form;
 * Save is a separate, always-present button in the footer.
 */
function WebhookField({
  url,
  path,
  generating,
  onGenerate,
}: {
  /** Full credential, including `?t=` — only ever set right after generate/rotate. */
  url: string | null;
  /** Token-less endpoint, loaded on edit so a forgotten URL is at least visible. */
  path: string | null;
  generating: boolean;
  onGenerate?: () => void;
}) {
  const [copied, setCopied] = React.useState(false);
  // ALL OR NOTHING: the full URL (token included) exists only right after it is generated.
  // Any other time nothing is shown — the only action is Regenerate.
  const shown = url ?? "";

  const copy = async (): Promise<void> => {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error("Could not copy — select the URL and copy it manually.");
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Webhook URL
      </span>
      <Input
        value={shown}
        readOnly
        placeholder={onGenerate ? (path ? "Hidden — shown only once, when generated." : "Not generated yet — hit generate.") : "Already issued."}
        aria-label="Webhook URL"
        className={onGenerate ? (shown ? "pr-[10.5rem]" : "pr-[8.75rem]") : "pr-11"}
        rightSlot={
          <div className="flex items-center gap-1.5">
            {onGenerate && (
              <button
                type="button"
                onClick={onGenerate}
                disabled={generating}
                className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--text-body)] transition hover:border-primary-500 hover:text-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {generating && <Spinner />}
                {url || path ? "Regenerate" : "Generate"}
              </button>
            )}
            {shown && (
            <button
              type="button"
              title="Copy"
              aria-label="Copy"
              onClick={() => void copy()}
              disabled={!shown}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--border)] text-[var(--text-body)] transition hover:border-primary-500 hover:text-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copied ? CheckIcon : ClipboardIcon}
            </button>
            )}
          </div>
        }
      />
      {url ? (
        <span className="text-xs text-warning">
          Shown once. Paste it into your store now — it cannot be displayed again.
        </span>
      ) : path ? (
        <span className="text-xs text-[var(--text-body)]">
          The URL (with its secret token) is shown only once, when it is generated. If you
          lost it, Regenerate — the old URL stops working at once.
        </span>
      ) : !onGenerate ? (
        <span className="text-xs text-[var(--text-body)]">
          Already issued. Regenerate it from the list if it leaked.
        </span>
      ) : null}
    </div>
  );
}

/**
 * Request signing (Custom Platform). The secret never travels on the wire: the
 * sender signs `X-Timestamp + "." + body` with HMAC-SHA256 and sends the hex in
 * `X-Signature`. Shown once; generating (or regenerating) makes signing
 * mandatory and invalidates the previous key.
 */
function SigningField({ id, exists, onGenerated }: { id: string | null; exists: boolean; onGenerated: () => void }) {
  const [secret, setSecret] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const generate = async (): Promise<void> => {
    if (!id) return;
    setBusy(true);
    try {
      const res = await generateAndCopy(rotateIntegrationSigningSecret(id), (r) => r.signingSecret);
      setSecret(res.signingSecret);
      onGenerated();
      notify.success("Signing secret generated — signed requests are now required.");
    } catch {
      notify.error("Could not generate the signing secret.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (): Promise<void> => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error("Could not copy — select the secret and copy it manually.");
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Signing secret
      </span>
      <Input
        value={secret ?? ""}
        readOnly
        placeholder={id ? (exists ? "Generated — shown only once. Regenerate for a new one (the old stops working)." : "Not generated — requests are accepted by URL only.") : "Generate the webhook URL first."}
        aria-label="Signing secret"
        className="pr-[8.75rem]"
        rightSlot={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void generate()}
              disabled={!id || busy}
              className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--text-body)] transition hover:border-primary-500 hover:text-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy && <Spinner />}
              {secret || exists ? "Regenerate" : "Generate"}
            </button>
            <button
              type="button"
              title="Copy"
              aria-label="Copy"
              onClick={() => void copy()}
              disabled={!secret}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--border)] text-[var(--text-body)] transition hover:border-primary-500 hover:text-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copied ? CheckIcon : ClipboardIcon}
            </button>
          </div>
        }
      />
      <span className={secret ? "text-xs text-warning" : "text-xs text-[var(--text-body)]"}>
        {secret
          ? "Shown once — store it now. Send X-Timestamp (unix seconds) and X-Signature = hex HMAC-SHA256(secret, timestamp + \".\" + body); requests older than 5 minutes are rejected."
          : "Recommended. Once generated, unsigned requests are rejected."}
      </span>
    </div>
  );
}

/**
 * Profile Fees — REQUIRED (`integrations.fee_profile_id` is NOT NULL, 051).
 * Every inbound order is classified by operation from this profile.
 *
 * Two groups: the country's STANDARD price lists ("Default profiles", `public`)
 * and anything negotiated for one client ("Other profiles"). The option set is
 * already market-filtered by the parent — a drop-shipping connection sees
 * drop-shipping profiles and nothing else, a services one sees every operation
 * except drop-shipping.
 *
 * `locked` (drop-shipping market): the profile is the country's drop-shipping
 * bundle, not a choice — the control is disabled and shows only that one.
 * Services: the operator must pick; there is no "None".
 */
function ProfileFeePicker({
  profiles,
  value,
  onChange,
  countryChosen,
  locked,
  t,
}: {
  profiles: ProfileFeePick[];
  value: string;
  onChange: (v: string) => void;
  countryChosen: boolean;
  locked: boolean;
  t: Translate;
}) {
  const def = profiles.filter((p) => p.public);
  const other = profiles.filter((p) => !p.public);
  const label = (p: ProfileFeePick): string =>
    `${p.name} · ${t(OPERATION_LABEL[p.operation])}`;

  const placeholder = !countryChosen
    ? "Pick a country first"
    : profiles.length === 0
      ? locked
        ? "No drop-shipping price list for this country — create one first"
        : "No price list for this market yet — create one first"
      : locked
        ? "Drop-shipping bundle"
        : "Select a profile fee…";

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Profile Fees <span className="text-[var(--danger)]">*</span>
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!countryChosen || locked}
        aria-label="Profile Fees"
        className={controlClass(false, "h-10")}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {def.length > 0 && (
          <optgroup label="Default profiles">
            {def.map((p) => (
              <option key={p.id} value={p.id}>
                {label(p)}
              </option>
            ))}
          </optgroup>
        )}
        {other.length > 0 && (
          <optgroup label="Other profiles">
            {other.map((p) => (
              <option key={p.id} value={p.id}>
                {label(p)}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}

/**
 * The Google Sheet pre-save check (053).
 *
 * Reading row 1 IS the test: if this account can open this tab, the poller can
 * too. It runs automatically once the account and link are set; the button is
 * the manual retry. The result is shown inline — green with the column/row
 * counts, or red with exactly what to fix (wrong tab name, no access, bad
 * link).
 */
function SheetProbe({
  canProbe,
  probing,
  result,
  onProbe,
}: {
  canProbe: boolean;
  probing: boolean;
  result: { ok: boolean; msg: string } | null;
  onProbe: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[var(--border)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Test the sheet</h2>
          <p className="mt-1 text-xs text-[var(--text-body)]">
            Opens the tab with the linked account to confirm it&rsquo;s
            readable, then fills the column mapping from the real headers.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={probing}
          disabled={!canProbe || probing}
          onClick={onProbe}
        >
          {result ? "Test again" : "Test connection"}
        </Button>
      </div>
      {!canProbe ? (
        <p className="text-xs text-[var(--text-body)]">
          Link a Google account and paste the sheet link to enable the test.
        </p>
      ) : result ? (
        <p
          className={`text-xs ${
            result.ok ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--danger)]"
          }`}
        >
          {result.ok ? "✓ " : "✕ "}
          {result.msg}
        </p>
      ) : null}
    </div>
  );
}
