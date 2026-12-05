"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, Check, Package, Palette, Plus, Radar, Rocket, Store } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { SelectField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { PixelEditor, pixelError } from "@/components/landing/PixelEditor";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { saveStore, STATUS_LABEL, type StoreSettings } from "@/lib/api/landing";
import { cn } from "@/lib/cn";
import { draftFrom, saveInput, SLUG_OK, slugFrom, whatsappOk, type StoreDraft } from "./store-draft";
import { FormGrid } from "./hub-ui";

/**
 * First visit to My Store: a welcome, then three short steps — each fits one
 * screen, no scrolling.
 *
 *   1. Brand            name, address, logo, colour, language
 *   2. Contact & ads    WhatsApp and the store's ad pixels
 *   3. Products         which of his landing pages go on the store, or make one
 *
 * Saved ONCE at the end (one `saveStore`), so an abandoned onboarding leaves no
 * half-store behind.
 */
export function StoreOnboarding({
  settings,
  merchantId,
  onDone,
}: {
  settings: StoreSettings;
  merchantId?: string;
  /** `nextTab` = which hub tab to open after saving (086: "products"). */
  onDone: (s: StoreSettings, nextTab?: "products") => void;
}) {
  const { t } = useI18n();
  const [step, setStep] = React.useState<-1 | 0 | 1 | 2>(-1);
  const [d, setD] = React.useState<StoreDraft>(() => draftFrom(settings));
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [visible, setVisible] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(settings.pages.map((p) => [p.id, p.storeVisible])),
  );
  const [busy, setBusy] = React.useState(false);
  const [country, setCountry] = React.useState("");
  const picked = settings.freeCountries.find((c) => String(c.id) === country);
  // A store lists only its own country's products.
  const pages = settings.pages.filter((p) => p.countryCode === picked?.code);
  const set = <K extends keyof StoreDraft>(k: K, v: StoreDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  const step0Ok = Boolean(picked) && d.name.trim().length >= 2 && SLUG_OK(d.slug);
  const step1Ok = whatsappOk(d.whatsapp) && d.pixels.every((p) => !pixelError(p));

  const finish = async (nextTab?: "products") => {
    setBusy(true);
    try {
      const s = await saveStore(
        saveInput(d, settings, merchantId, {
          countryId: picked?.id,
          pages: pages.map((p) => ({ id: p.id, visible: visible[p.id] ?? true })),
        }),
      );
      // 086 — a new store waits for review unless its creator may publish.
      notify.success(t(s.active ? "hub.onb.done" : "hub.onb.inReview"));
      onDone(s, nextTab);
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  if (step === -1) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-5 py-10 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[var(--brand)]/10 text-[var(--brand)]">
          <Store className="h-8 w-8" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">{t("hub.onb.welcome")}</h1>
          <p className="mt-2 text-sm text-[var(--text-body)]">{t("hub.onb.welcomeSub")}</p>
        </div>
        <ul className="grid w-full gap-2 text-start sm:grid-cols-3">
          {[
            { icon: Palette, k: "hub.onb.s1" as const },
            { icon: Radar, k: "hub.onb.s2" as const },
            { icon: Package, k: "hub.onb.s3" as const },
          ].map(({ icon: Icon, k }, i) => (
            <li key={k} className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] p-3 text-sm">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--surface-muted)] text-xs font-semibold">
                {i + 1}
              </span>
              <Icon className="h-4 w-4 text-[var(--text-muted)]" />
              {t(k)}
            </li>
          ))}
        </ul>
        <Button onClick={() => setStep(0)}>
          <Rocket className="h-4 w-4" /> {t("hub.onb.start")}
        </Button>
      </div>
    );
  }

  const steps = [t("hub.onb.s1"), t("hub.onb.s2"), t("hub.onb.s3")];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <ol className="flex items-center gap-2">
        {steps.map((label, i) => (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span
              className={cn(
                "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                i < step
                  ? "bg-[var(--brand)] text-white"
                  : i === step
                    ? "border-2 border-[var(--brand)] text-[var(--brand)]"
                    : "bg-[var(--surface-muted)] text-[var(--text-muted)]",
              )}
            >
              {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={cn("truncate text-sm", i === step ? "font-semibold" : "text-[var(--text-body)]")}>{label}</span>
            {i < steps.length - 1 ? <span className="h-px flex-1 bg-[var(--border)]" /> : null}
          </li>
        ))}
      </ol>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5">
        {step === 0 ? (
          <div className="grid gap-5 sm:grid-cols-[1fr_15rem]">
            <FormGrid>
              <SelectField
                label={t("hub.onb.country")}
                value={country}
                onChange={setCountry}
                options={[
                  { value: "", label: t("hub.onb.countryPick") },
                  ...settings.freeCountries.map((c) => ({ value: String(c.id), label: c.name })),
                ]}
              />
              <TextField
                label={t("store.name")}
                name="name"
                required
                wide
                maxLength={120}
                value={d.name}
                onChange={(v) => {
                  set("name", v);
                  if (!slugTouched) set("slug", slugFrom(v));
                }}
              />
              <TextField
                label={t("store.slug")}
                name="slug"
                required
                wide
                maxLength={60}
                value={d.slug}
                onChange={(v) => {
                  setSlugTouched(true);
                  set("slug", v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-"));
                }}
                error={d.slug && !SLUG_OK(d.slug) ? t("store.slugInvalid") : undefined}
                hint={`/s/${d.slug || "…"}`}
              />
              <TextField label={t("store.tagline")} wide maxLength={200} value={d.tagline} onChange={(v) => set("tagline", v)} />
              <label className="col-span-full flex items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium">{t("hub.prot.landingTitle")}</span>
                  <span className="text-xs text-[var(--text-muted)]">
                    {d.landingMode ? t("hub.prot.landingOn") : t("hub.prot.landingOff")}
                  </span>
                </span>
                <Switch
                  checked={d.landingMode}
                  onCheckedChange={(v) => set("landingMode", v)}
                  aria-label={t("hub.prot.landingTitle")}
                />
              </label>
              <SelectField
                label={t("lp.locale.title")}
                value={d.locale}
                onChange={(v) => set("locale", v as StoreDraft["locale"])}
                options={[
                  { value: "ar", label: "العربية" },
                  { value: "en", label: "English" },
                ]}
              />
              <label className="flex flex-col gap-1 text-sm font-medium">
                {t("store.color")}
                <span className="flex items-center gap-2">
                  <input
                    type="color"
                    value={d.brandColor}
                    onChange={(e) => set("brandColor", e.target.value)}
                    className="h-10 w-12 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent p-0.5"
                  />
                  <code className="text-xs">{d.brandColor}</code>
                </span>
              </label>
            </FormGrid>
            <div className="flex flex-col gap-3">
              <MediaInput label={t("store.logo")} folder="landing" value={d.logoUrl} onChange={(v) => set("logoUrl", v)} />
              <BrandPreview d={d} />
            </div>
          </div>
        ) : step === 1 ? (
          <div className="flex flex-col gap-5">
            <TextField
              label={t("lp.wa.label")}
              mode="tel"
              maxLength={24}
              value={d.whatsapp}
              onChange={(v) => set("whatsapp", v)}
              error={!whatsappOk(d.whatsapp) ? t("lp.wa.invalid") : undefined}
              hint={t("lp.wa.hint")}
            />
            <div>
              <h3 className="text-sm font-semibold">{t("hub.pixels.title")}</h3>
              <p className="mb-2 text-xs text-[var(--text-muted)]">{t("hub.pixels.hint")}</p>
              <PixelEditor value={d.pixels} onChange={(v) => set("pixels", v)} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-[var(--text-body)]">{t("hub.onb.productsHint")}</p>
            {pages.length ? (
              <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
                {pages.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 p-2.5">
                    {p.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.thumbnail} alt="" className="h-10 w-10 rounded-[var(--radius-sm)] object-cover" />
                    ) : (
                      <span className="h-10 w-10 rounded-[var(--radius-sm)] bg-[var(--surface-muted)]" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.title}</span>
                      <span className="text-xs text-[var(--text-muted)]">{t(STATUS_LABEL[p.status])}</span>
                    </span>
                    <Switch
                      checked={visible[p.id] ?? true}
                      onCheckedChange={(v) => setVisible((x) => ({ ...x, [p.id]: v }))}
                      aria-label={t("store.show")}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--text-muted)]">
                {t("hub.onb.noProducts")}
              </p>
            )}
            {/* 086 — saves the store FIRST (nothing typed is lost), then opens
                the hub on its Products tab, where "Add product" lives. */}
            <button
              type="button"
              disabled={busy || !step0Ok || !step1Ok}
              onClick={() => void finish("products")}
              className="inline-flex items-center gap-2 self-start text-sm font-semibold text-[var(--brand)] hover:underline disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> {t("hub.products.add")}
            </button>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={() => setStep((s) => (s - 1) as typeof step)}>
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("act.back")}
        </Button>
        {step < 2 ? (
          <Button
            size="sm"
            disabled={step === 0 ? !step0Ok : !step1Ok}
            onClick={() => setStep((s) => (s + 1) as typeof step)}
          >
            {t("act.continue")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Button>
        ) : (
          <Button size="sm" loading={busy} disabled={!step0Ok || !step1Ok} onClick={() => void finish()}>
            <Rocket className="h-4 w-4" /> {t("hub.onb.launch")}
          </Button>
        )}
      </footer>
    </div>
  );
}

/** A tiny live preview of the storefront header — logo/mark, name, colour. */
export function BrandPreview({ d }: { d: StoreDraft }) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-white text-[#0b1220]">
      <div className="px-2 py-1 text-center text-[10px] font-semibold text-white" style={{ background: d.brandColor }}>
        {d.tagline || "—"}
      </div>
      <div className="flex items-center gap-2 p-2.5" dir={d.locale === "ar" ? "rtl" : "ltr"}>
        {d.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.logoUrl} alt="" className="h-7 w-auto max-w-[5rem] object-contain" />
        ) : (
          <span className="grid h-7 w-7 place-items-center rounded-md bg-[#0b1220] text-xs font-bold text-white">
            {(d.mark || d.name).slice(0, 1) || "S"}
          </span>
        )}
        <span className="truncate text-sm font-bold">{d.name || "…"}</span>
        <span className="ms-auto h-6 w-14 rounded-full" style={{ background: d.brandColor }} />
      </div>
    </div>
  );
}
