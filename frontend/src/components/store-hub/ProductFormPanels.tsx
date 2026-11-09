"use client";

import * as React from "react";
import { ChevronDown, Plus, Trash2, Upload, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { MessageKey } from "@/lib/i18n";
import { controlClass, SearchSelectField } from "@/components/form/Field";
import { uploadMedia } from "@/lib/api/media";
import { notify } from "@/lib/notify";
import { formatMoney } from "@/lib/api/wallet";
import type { ProfileFeePick } from "@/lib/api/finance";
import type { LandingEditorSku, LandingImage, LandingMarket } from "@/lib/api/landing";
import {
  ColorPick,
  deriveTheme,
  htmlToText,
  offerErrors,
  textToHtml,
  type LandingContentState,
} from "@/components/landing/ContentEditor";
import { ArrowSlider } from "@/components/ui/ArrowSlider";
import { THEMES } from "./themes";

type T = (k: MessageKey) => string;

/** A tiny labelled cell: label above a control, no hints, no wasted rows. */
function Cell({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</span>
      {children}
    </label>
  );
}

/** A titled panel: one thin header line, tight padding. */
export function Panel({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] p-3", className)}>
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

/* ── Look: 10 real theme covers + your own colours ──────────────────────────── */

export function ThemeCovers({
  t,
  content,
  setContent,
}: {
  t: T;
  content: LandingContentState;
  setContent: (c: LandingContentState) => void;
}) {
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const active = THEMES.find((th) => same(content.theme.brand, th.brand) && same(content.theme.cta, th.button));
  return (
    <div className="flex flex-col gap-2">
      <ArrowSlider role="radiogroup" label={t("hub.theme.title")}>
        {THEMES.map((th) => {
          const on = active?.id === th.id;
          return (
            <button
              key={th.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setContent({ ...content, theme: deriveTheme(th.brand, th.button) })}
              className={cn(
                "relative w-[88px] shrink-0 snap-start overflow-hidden rounded-[var(--radius-md)] border-2",
                on ? "border-primary-500" : "border-[var(--border)] hover:border-primary-300",
              )}
            >
              <span className="flex h-11 flex-col justify-between p-1.5" style={{ background: th.brand }}>
                <span className="h-1 w-8 rounded-full bg-white/70" />
                <span className="h-3.5 w-full rounded-[4px]" style={{ background: th.button, boxShadow: "0 0 0 1px rgba(255,255,255,.35)" }} />
              </span>
              <span className="block truncate bg-[var(--surface)] px-1 py-0.5 text-center text-[10px] font-medium">
                {t(`hub.theme.${th.id}` as MessageKey)}
              </span>
            </button>
          );
        })}
      </ArrowSlider>
      <div className={cn("flex flex-wrap items-end gap-x-5 gap-y-1 rounded-[var(--radius-md)] px-1", !active && "ring-1 ring-primary-500/50")}>
        <ColorPick
          label={t("lp.look.brand")}
          value={content.theme.brand}
          onChange={(c) => setContent({ ...content, theme: deriveTheme(c, content.theme.cta) })}
        />
        <ColorPick
          label={t("lp.look.cta")}
          value={content.theme.cta}
          onChange={(c) => setContent({ ...content, theme: deriveTheme(content.theme.brand, c) })}
        />
      </div>
    </div>
  );
}

/* ── Photos: a strip of small thumbnails, no dropzones ──────────────────────── */

export function PhotoStrip({
  t,
  images,
  setImages,
  title,
}: {
  t: T;
  images: LandingImage[];
  setImages: React.Dispatch<React.SetStateAction<LandingImage[]>>;
  title: string;
}) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = React.useState(false);

  const add = async (files: FileList | null): Promise<void> => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files).slice(0, 20 - images.length)) {
        const url = await uploadMedia(f, "landing");
        setImages((prev) => [...prev, { url, alt: title, width: 0, height: 0 }]);
      }
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      {images.map((img, i) => (
        <div key={`${img.url}-${i}`} className="group relative h-16 w-16 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img.url} alt="" className="h-full w-full object-cover" />
          {i === 0 ? (
            <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[9px] leading-4 text-white">1</span>
          ) : null}
          <button
            type="button"
            aria-label={t("act.remove")}
            onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
            className="absolute end-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-black/70 text-white opacity-0 group-hover:opacity-100 focus:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
      {images.length < 20 ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="grid h-16 w-16 place-items-center rounded-[var(--radius-md)] border border-dashed border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--text-muted)]"
          aria-label={t("lp.photos.add")}
        >
          {busy ? <span className="text-[10px]">…</span> : <Upload className="h-4 w-4" />}
        </button>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => void add(e.target.files)}
      />
    </div>
  );
}

/* ── Prices: one line per variety ───────────────────────────────────────────── */

export function PriceRows({
  t,
  skus,
  setSkus,
  priceErrors,
  currency,
}: {
  t: T;
  skus: LandingEditorSku[];
  setSkus: React.Dispatch<React.SetStateAction<LandingEditorSku[]>>;
  priceErrors: Map<string, string>;
  currency: string;
}) {
  const patch = (i: number, p: Partial<LandingEditorSku>): void =>
    setSkus((prev) => prev.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-[minmax(0,10rem)_7rem_7rem] items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        <span>{t("lp.price.variety")}</span>
        <span>{t("lp.price.sell")}</span>
        <span>{t("lp.price.was")}</span>
      </div>
      {skus.map((s, i) => {
        const err = priceErrors.get(s.skuId);
        return (
          <div key={s.skuId} className="flex flex-col gap-0.5">
            <div className="grid grid-cols-[minmax(0,10rem)_7rem_7rem] items-center gap-2">
              <span className="truncate text-sm font-medium" title={s.varietyLabel || undefined}>
                {s.varietyLabel || t("lp.price.single")}
              </span>
              <input
                inputMode="decimal"
                value={s.price}
                aria-invalid={err ? true : undefined}
                onChange={(e) => patch(i, { price: e.target.value })}
                className={controlClass(Boolean(err), "!h-8")}
              />
              <input
                inputMode="decimal"
                value={s.compareAtPrice ?? ""}
                placeholder={t("lp.price.optional")}
                onChange={(e) => patch(i, { compareAtPrice: e.target.value })}
                className={controlClass(false, "!h-8")}
              />
            </div>
            {err ? (
              <span className="text-[11px] text-danger">{err}</span>
            ) : s.suggestedMin ? (
              <span className="text-[11px] text-[var(--text-muted)]">
                {t("lp.price.suggested").replace("{v}", formatMoney(s.suggestedMin, currency))}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* ── Basics ─────────────────────────────────────────────────────────────────── */

export function BasicsGrid({
  t,
  title,
  setTitle,
  slug,
  setSlug,
  badge,
  setBadge,
  market,
  feeProfileId,
  setFeeProfileId,
  feeProfileOptions,
}: {
  t: T;
  title: string;
  setTitle: (v: string) => void;
  slug: string;
  setSlug: (v: string) => void;
  badge: string;
  setBadge: (v: string) => void;
  market: LandingMarket;
  feeProfileId: string;
  setFeeProfileId: (v: string) => void;
  feeProfileOptions: ProfileFeePick[];
}) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <Cell label={t("lp.field.title")} className="sm:col-span-2">
        <input
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          className={controlClass(title.trim().length < 3, "!h-9")}
        />
      </Cell>
      <Cell label={t("lp.field.slug")}>
        <input
          value={slug}
          maxLength={160}
          onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-"))}
          className={controlClass(slug.trim().length < 3, "!h-9")}
          dir="ltr"
        />
      </Cell>
      <Cell label={t("lp.field.badge")}>
        <input value={badge} maxLength={60} onChange={(e) => setBadge(e.target.value)} className={controlClass(false, "!h-9")} />
      </Cell>
      {market === "wholesale" ? (
        <div className="sm:col-span-2">
          <SearchSelectField
            label={t("lp.feeProfile.label")}
            name="feeProfileId"
            required
            value={feeProfileId}
            onChange={setFeeProfileId}
            options={feeProfileOptions.map((p) => ({ value: String(p.id), label: p.name }))}
            placeholder={t("lp.feeProfile.placeholder")}
          />
        </div>
      ) : null}
    </div>
  );
}

/* ── Quantity offers + delivery / countdown ─────────────────────────────────── */

export function OffersPanel({
  t,
  content,
  setContent,
  skus,
  currency,
}: {
  t: T;
  content: LandingContentState;
  setContent: (c: LandingContentState) => void;
  skus: LandingEditorSku[];
  currency: string;
}) {
  const unit = Number(skus[0]?.price ?? 0);
  const errs = offerErrors(content.offers, skus, t);
  const set = (offers: LandingContentState["offers"]): void => setContent({ ...content, offers });
  const upd = (i: number, p: Partial<LandingContentState["offers"][number]>): void =>
    set(content.offers.map((o, j) => (j === i ? { ...o, ...p } : o)));
  const addOffer = (): void => {
    const nextQty = Math.max(1, ...content.offers.map((o) => Number(o.qty) || 1)) + 1;
    const suggested = unit ? Math.round(unit * nextQty * 0.85) : 0;
    set([...content.offers, { qty: String(nextQty), total: suggested ? String(suggested) : "", label: "" }]);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-[3.25rem_6rem_minmax(0,1fr)_1.75rem] items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        <span>{t("lp.offers.qtyCol")}</span>
        <span>{t("lp.offers.totalCol")}</span>
        <span>{t("lp.offers.labelCol")}</span>
        <span />
      </div>
      <div className="grid grid-cols-[3.25rem_6rem_minmax(0,1fr)_1.75rem] items-center gap-2 text-xs text-[var(--text-muted)]">
        <span>1</span>
        <span>{unit ? formatMoney(unit.toFixed(2), currency) : "—"}</span>
        <span>{t("lp.offers.single")}</span>
        <span />
      </div>
      {content.offers.map((o, i) => {
        const q = Number(o.qty);
        const tot = Number(o.total);
        const per = q > 0 && tot > 0 ? (tot / q).toFixed(2) : null;
        return (
          <div key={i} className="grid grid-cols-[3.25rem_6rem_minmax(0,1fr)_1.75rem] items-center gap-2">
            <input
              inputMode="numeric"
              aria-label={t("lp.offers.qtyCol")}
              className={controlClass(false, "!h-8")}
              value={o.qty}
              onChange={(e) => upd(i, { qty: e.target.value.replace(/\D/g, "") })}
            />
            <input
              inputMode="decimal"
              aria-label={t("lp.offers.totalCol")}
              title={per ? t("lp.offers.perPiece").replace("{v}", formatMoney(per, currency)) : undefined}
              className={controlClass(false, "!h-8")}
              value={o.total}
              onChange={(e) => upd(i, { total: e.target.value })}
            />
            <input
              aria-label={t("lp.offers.labelCol")}
              className={controlClass(false, "!h-8")}
              value={o.label}
              maxLength={30}
              placeholder={t("lp.offers.labelPh")}
              onChange={(e) => upd(i, { label: e.target.value })}
            />
            <button
              type="button"
              aria-label={t("act.remove")}
              onClick={() => set(content.offers.filter((_, j) => j !== i))}
              className="grid h-8 w-7 place-items-center text-danger"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
      {errs.length ? (
        <ul className="text-[11px] text-danger">
          {[...new Set(errs)].map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
      {content.offers.length < 5 ? (
        <button type="button" onClick={addOffer} className="inline-flex items-center gap-1 self-start text-xs font-medium text-[var(--brand)] hover:underline">
          <Plus className="h-3.5 w-3.5" /> {t("lp.offers.add")}
        </button>
      ) : null}
    </div>
  );
}

export function DeliveryRow({
  t,
  content,
  setContent,
}: {
  t: T;
  content: LandingContentState;
  setContent: (c: LandingContentState) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
      <label className="flex h-9 items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={content.freeShipping}
          onChange={(e) => setContent({ ...content, freeShipping: e.target.checked })}
          className="h-4 w-4 accent-[var(--brand)]"
        />
        {t("lp.offer.freeShipping")}
      </label>
      <Cell label={t("lp.offer.endsAt")} className="min-w-[13rem] flex-1">
        <input
          type="datetime-local"
          value={content.offerEndsAt}
          onChange={(e) =>
            setContent({
              ...content,
              offerEndsAt: e.target.value,
              flags: { ...content.flags, urgency: Boolean(e.target.value) },
            })
          }
          className={controlClass(false, "!h-9")}
        />
      </Cell>
    </div>
  );
}

/* ── FAQ: collapsed rows, open one at a time ────────────────────────────────── */

export function FaqPanel({
  t,
  content,
  setContent,
}: {
  t: T;
  content: LandingContentState;
  setContent: (c: LandingContentState) => void;
}) {
  const [open, setOpen] = React.useState<number | null>(null);
  const set = (details: LandingContentState["details"]): void => setContent({ ...content, details });
  return (
    <div className="flex flex-col gap-1.5">
      {content.details.map((d, i) => (
        <div key={i} className="rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="flex items-center gap-1 px-2 py-1">
            <button
              type="button"
              aria-expanded={open === i}
              aria-label={t("lp.field.body")}
              onClick={() => setOpen(open === i ? null : i)}
              className="grid h-7 w-7 shrink-0 place-items-center text-[var(--text-muted)]"
            >
              <ChevronDown className={cn("h-4 w-4 transition-transform", open === i && "rotate-180")} />
            </button>
            <input
              value={d.title}
              maxLength={120}
              aria-label={t("lp.field.heading")}
              onChange={(e) => set(content.details.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
              className="h-8 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
            />
            <button
              type="button"
              aria-label={t("act.remove")}
              onClick={() => set(content.details.filter((_, j) => j !== i))}
              className="grid h-7 w-7 shrink-0 place-items-center text-danger"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {open === i ? (
            <textarea
              rows={3}
              maxLength={4000}
              aria-label={t("lp.field.body")}
              value={htmlToText(d.html)}
              onChange={(e) =>
                set(content.details.map((x, j) => (j === i ? { ...x, html: textToHtml(e.target.value) } : x)))
              }
              className={cn(controlClass(false), "m-2 mt-0 !h-auto w-[calc(100%-1rem)]")}
            />
          ) : null}
        </div>
      ))}
      {content.details.length < 12 ? (
        <button
          type="button"
          onClick={() => {
            set([...content.details, { icon: "help", title: "", html: "" }]);
            setOpen(content.details.length);
          }}
          className="inline-flex items-center gap-1 self-start text-xs font-medium text-[var(--brand)] hover:underline"
        >
          <Plus className="h-3.5 w-3.5" /> {t("lp.list.add")}
        </button>
      ) : null}
    </div>
  );
}
