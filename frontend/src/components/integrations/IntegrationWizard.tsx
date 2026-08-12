"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Stepper } from "@/components/ui/Stepper";
import { Input } from "@/components/ui/Input";
import { SearchSelectField, SelectField, TextField } from "@/components/form/Field";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { fetchCountries, fetchUsers, type AdminCountryRow, type AdminUserRow } from "@/lib/api/admin";
import { ErrorState } from "@/components/feedback/ErrorState";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  fetchIntegration,
  isMappedType,
  isPushType,
  MARKET_LABEL,
  saveIntegration,
  TYPE_LABEL,
  type IntegrationMarket,
  type IntegrationType,
  type MappingLine,
} from "@/lib/api/integrations";
import { PlatformLogo } from "./PlatformLogo";
import { MappingEditor } from "./MappingEditor";
import { ProductScopePicker } from "./ProductScopePicker";

const TYPES: IntegrationType[] = ["shopify", "easy_order", "custom", "google_sheet"];

/** Fields that are locked once the connection exists — changing them breaks it. */
const LOCKED_ON_EDIT = "Locked after creation.";

export function IntegrationWizard({ integrationId }: { integrationId?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  const editing = Boolean(integrationId);
  const isAdmin = (me?.permissions ?? []).includes("integrations.viewAll");

  const [step, setStep] = React.useState(0);
  const [type, setType] = React.useState<IntegrationType>("shopify");
  const [label, setLabel] = React.useState("");
  const [market, setMarket] = React.useState<IntegrationMarket>("dropshipping");
  const [countryId, setCountryId] = React.useState("");
  const [userId, setUserId] = React.useState("");
  const [skuIds, setSkuIds] = React.useState<string[]>([]);
  const [storeName, setStoreName] = React.useState("");
  const [storefrontUrl, setStorefrontUrl] = React.useState("");
  const [spreadsheetId, setSpreadsheetId] = React.useState("");
  const [sheetName, setSheetName] = React.useState("");
  const [mapping, setMapping] = React.useState<{
    fields: MappingLine[];
    products: MappingLine[];
    extras: MappingLine[];
  } | null>(null);

  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [merchants, setMerchants] = React.useState<AdminUserRow[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(editing);
  const [loadError, setLoadError] = React.useState(false);
  const [webhookUrl, setWebhookUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q).then((p) => setCountries(p.rows)).catch(() => setCountries([]));
  }, []);

  React.useEffect(() => {
    if (!isAdmin) return;
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    q.append("roleKeys", "merchant");
    fetchUsers(q).then((p) => setMerchants(p.rows)).catch(() => setMerchants([]));
  }, [isAdmin]);

  React.useEffect(() => {
    if (!integrationId) return;
    let alive = true;
    fetchIntegration(integrationId)
      .then((d) => {
        if (!alive) return;
        const r = d.integration;
        setType(r.type);
        setLabel(r.label);
        setMarket(r.market);
        setCountryId(String(r.countryId));
        setUserId(r.userId);
        setSkuIds(d.products.map((p) => p.skuId));
        setStoreName(r.target.storeName ?? "");
        setStorefrontUrl(r.target.storefrontUrl ?? "");
        setSpreadsheetId(r.target.spreadsheetId ?? "");
        setSheetName(r.target.sheetName ?? "");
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

  const pickType = (next: IntegrationType): void => {
    setType(next);
    if (!editing) window.setTimeout(() => setStep(1), 700);
  };

  const submit = async (): Promise<void> => {
    setError(null);
    if (!label.trim()) return setError("Add a note so you can tell this connection apart.");
    if (!countryId) return setError("Pick a country.");
    if (type !== "google_sheet" && !storeName.trim()) return setError("Store name is required.");
    if (type === "google_sheet" && !spreadsheetId.trim()) return setError("Sheet link is required.");
    if (isMappedType(type) && !mapping) return setError("Fill in the schema below.");

    setBusy(true);
    try {
      const res = await saveIntegration({
        id: integrationId,
        label: label.trim(),
        type,
        market,
        countryId: Number(countryId),
        userId: isAdmin && userId ? userId : undefined,
        storeName: storeName.trim() || undefined,
        storefrontUrl: storefrontUrl.trim() || undefined,
        spreadsheetId: type === "google_sheet" ? spreadsheetId.trim() || undefined : undefined,
        sheetName: type === "google_sheet" ? sheetName.trim() || undefined : undefined,
        mapping:
          isMappedType(type) && mapping
            ? {
                fields: mapping.fields.map((l) => ({ key: l.key, parameter: l.parameter })),
                products: mapping.products.map((l) => ({ key: l.key, parameter: l.parameter })),
                extras: mapping.extras.map((l) => ({ key: l.key, parameter: l.parameter })),
              }
            : undefined,
        skuIds,
      });

      if (!editing && res.webhookUrl) {
        // Stay put: this is the only time the token exists.
        setWebhookUrl(res.webhookUrl);
        notify.success("Integration created.");
      } else {
        notify.success(editing ? "Saved." : "Integration created.");
        router.push("/integrations");
      }
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      setError(message);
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

  const steps = [{ label: "Platform" }, { label: "Market & products" }, { label: "Setup" }];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">
          {editing ? label || "Edit integration" : t("act.addIntegration")}
        </h1>
        <Link href="/integrations" className="text-sm underline">
          {t("common.cancel")}
        </Link>
      </header>

      <Stepper steps={steps} current={step} onStepClick={editing ? setStep : undefined} />

      {step === 0 && (
        <StepPlatform value={type} onPick={pickType} locked={editing} t={t} />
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
              onChange={setUserId}
              disabled={editing}
              hint={editing ? LOCKED_ON_EDIT : "Leave empty to add it to yourself."}
              options={merchants.map((m) => ({
                value: m.id,
                label: m.storeName || m.username,
              }))}
            />
          )}
          <SelectField
            label={t("col.market")}
            name="market"
            required
            invalid={false}
            value={market}
            onChange={(v) => setMarket(v as IntegrationMarket)}
            disabled={editing}
            hint={editing ? LOCKED_ON_EDIT : undefined}
            options={(["dropshipping", "wholesale"] as const).map((v) => ({
              value: v,
              label: t(MARKET_LABEL[v]),
            }))}
          />
          <SearchSelectField
            label={t("col.country")}
            name="countryId"
            required
            invalid={false}
            value={countryId}
            onChange={setCountryId}
            disabled={editing}
            hint={editing ? LOCKED_ON_EDIT : undefined}
            options={countries.map((c) => ({ value: String(c.id), label: c.name }))}
          />

          <div className="sm:col-span-2">
            <ProductScopePicker
              countryId={countryId ? Number(countryId) : null}
              market={market}
              userId={isAdmin && userId ? userId : undefined}
              value={skuIds}
              onChange={setSkuIds}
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
              options={TYPES.map((v) => ({ value: v, label: t(TYPE_LABEL[v]) }))}
            />
            <TextField
              label="Note"
              name="label"
              required
              invalid={false}
              value={label}
              onChange={setLabel}
              placeholder="My main store"
            />
          </div>

          <SetupFields
            type={type}
            editing={editing}
            storeName={storeName}
            setStoreName={setStoreName}
            storefrontUrl={storefrontUrl}
            setStorefrontUrl={setStorefrontUrl}
            spreadsheetId={spreadsheetId}
            setSpreadsheetId={setSpreadsheetId}
            sheetName={sheetName}
            setSheetName={setSheetName}
            webhookUrl={webhookUrl}
          />

          {isMappedType(type) && (
            <MappingEditor value={mapping} onChange={setMapping} typeLabel={t(TYPE_LABEL[type])} />
          )}
        </section>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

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
            disabled={step === 1 && !countryId}
          >
            Next
          </Button>
        ) : webhookUrl ? (
          <Button size="sm" variant="primary" onClick={() => router.push("/integrations")}>
            Done
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => void submit()} disabled={busy}>
            {busy && <Spinner />}
            {t("common.save")}
          </Button>
        )}
      </footer>
    </div>
  );
}

/** Step 1 — four big cards, 2×2. */
function StepPlatform({
  value,
  onPick,
  locked,
  t,
}: {
  value: IntegrationType;
  onPick: (t: IntegrationType) => void;
  locked: boolean;
  t: (k: MessageKey) => string;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      {TYPES.map((type) => {
        const on = value === type;
        return (
          <button
            key={type}
            type="button"
            disabled={locked}
            onClick={() => onPick(type)}
            aria-pressed={on}
            className={`flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border-2 p-6 transition ${
              on
                ? "border-[var(--accent)] bg-[var(--surface-2)]"
                : "border-[var(--border)] hover:border-[var(--accent)]"
            } ${locked ? "cursor-not-allowed opacity-60" : ""}`}
          >
            <PlatformLogo type={type} className="h-16 w-16" />
            <span className="text-base font-semibold">{t(TYPE_LABEL[type])}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Step 3 — the fields that differ per platform. */
function SetupFields({
  type,
  editing,
  storeName,
  setStoreName,
  storefrontUrl,
  setStorefrontUrl,
  spreadsheetId,
  setSpreadsheetId,
  sheetName,
  setSheetName,
  webhookUrl,
}: {
  type: IntegrationType;
  editing: boolean;
  storeName: string;
  setStoreName: (v: string) => void;
  storefrontUrl: string;
  setStorefrontUrl: (v: string) => void;
  spreadsheetId: string;
  setSpreadsheetId: (v: string) => void;
  sheetName: string;
  setSheetName: (v: string) => void;
  webhookUrl: string | null;
}) {
  if (type === "google_sheet") {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Sheet link"
          name="spreadsheetId"
          required
          invalid={false}
          value={spreadsheetId}
          onChange={setSpreadsheetId}
          placeholder="https://docs.google.com/spreadsheets/d/…"
          wide
        />
        <TextField
          label="Sheet name"
          name="sheetName"
          required={false}
          invalid={false}
          value={sheetName}
          onChange={setSheetName}
          placeholder="Sheet1"
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {isPushType(type) && <WebhookField url={webhookUrl} editing={editing} />}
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
        hint="Confirmed automatically on the first order that arrives."
      />
    </div>
  );
}

/** Read-only webhook URL. Copy only — generated by the server, never typed. */
function WebhookField({ url, editing }: { url: string | null; editing: boolean }) {
  const [copied, setCopied] = React.useState(false);

  const copy = async (): Promise<void> => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error("Could not copy — select the URL and copy it manually.");
    }
  };

  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Webhook URL
      </span>
      {url ? (
        <>
          <div className="flex items-center gap-2">
            <Input value={url} readOnly aria-label="Webhook URL" />
            <Button size="sm" variant="primary" type="button" onClick={() => void copy()}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <span className="text-xs text-warning">
            Shown once. Paste it into your store now — it cannot be displayed again.
          </span>
        </>
      ) : (
        <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--text-body)]">
          {editing
            ? "Already issued. Regenerate it from the list if it leaked."
            : "Generated automatically when you save."}
        </span>
      )}
    </div>
  );
}
