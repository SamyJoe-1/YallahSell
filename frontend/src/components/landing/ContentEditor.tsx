"use client";

import * as React from "react";
import { FileText, MessageCircle, Paintbrush, Star, Tags } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { HubTabs } from "@/components/store-hub/hub-ui";
import {
  DateTimeField,
  SelectField,
  SwitchField,
  TextField,
  controlClass,
} from "@/components/form/Field";
import { formatMoney } from "@/lib/api/wallet";
import type { MessageKey } from "@/lib/i18n";
import type {
  LandingCopy,
  LandingDetailBlock,
  LandingEditorial,
  LandingEditorSku,
  LandingFlags,
  LandingLocale,
  LandingOffer,
  LandingPayment,
  LandingReviews,
  LandingTemplate,
  LandingTheme,
  LandingTrustItem,
} from "@/lib/api/landing";

/**
 * Step 5 — Content & offers (083).
 *
 * Everything a seller moving off Shopify/Salla/EasyOrders customises on a COD
 * page, and that until now was seeded once and never editable: colours, which
 * sections show, the trust strip, the FAQ, reviews, the countdown, button
 * wording, the quantity-offer ladder, WhatsApp and the thank-you message.
 *
 * It edits ONE plain object (`LandingContentState`) the wizard owns and sends
 * on save, so nothing here can silently drop a field the way the old save did
 * (it re-sent the SEED for these, which wiped reviews, copy overrides and the
 * countdown on every edit).
 */

export interface OfferDraft {
  qty: string;
  total: string;
  label: string;
}

export interface LandingContentState {
  theme: LandingTheme;
  flags: LandingFlags;
  trust: LandingTrustItem[];
  payments: LandingPayment[];
  details: LandingDetailBlock[];
  reviews: LandingReviews;
  editorial: LandingEditorial | null;
  copy: LandingCopy;
  footerText: string;
  /** `datetime-local` value, or "" for no countdown. */
  offerEndsAt: string;
  freeShipping: boolean;
  offers: OfferDraft[];
  whatsapp: string;
  thankYouMessage: string;
}

type ContentPart = "offers" | "look" | "content" | "reviews" | "checkout";

export const LANDING_ICONS = [
  "truck",
  "return",
  "cash",
  "shield",
  "bolt",
  "leaf",
  "list",
  "bag",
  "star",
  "help",
] as const;

/* ── conversions the wizard needs on load and on save ──────────────────────── */

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c]);

/** Plain text (blank line = new paragraph) → the sanitised-HTML the API stores. */
export function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Stored HTML → editable plain text. Lossy on purpose: sellers write text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h[2-4])>\s*/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** ISO instant → `datetime-local` in the browser's zone, and back. */
export function isoToLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function localInputToIso(v: string): string | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function offersFrom(list: LandingOffer[] | undefined): OfferDraft[] {
  return (list ?? []).map((o) => ({
    qty: String(o.qty),
    total: o.total,
    label: o.label ?? "",
  }));
}

/* ── colour: two picks, ten resolved values ────────────────────────────────── */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h.slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b]
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([
    x[0] + (y[0] - x[0]) * t,
    x[1] + (y[1] - x[1]) * t,
    x[2] + (y[2] - x[2]) * t,
  ]);
}

/**
 * The page renders in the VISITOR's colour scheme, so both schemes are stored
 * (041). A seller picks two colours; the other eight are derived here — lighter
 * on dark grounds, deeper on light — instead of asking him for ten hexes.
 */
export function deriveTheme(brand: string, cta: string): LandingTheme {
  return {
    brand,
    brandDeep: mix(brand, "#000000", 0.25),
    brandTint: mix(brand, "#ffffff", 0.88),
    cta,
    ctaHover: mix(cta, "#ffffff", 0.12),
    brandDark: mix(brand, "#ffffff", 0.4),
    brandDeepDark: mix(brand, "#ffffff", 0.58),
    brandTintDark: mix(brand, "#000000", 0.78),
    ctaDark: mix(cta, "#ffffff", 0.08),
    ctaHoverDark: mix(cta, "#ffffff", 0.2),
  };
}

/* ── validation, mirroring the server's offer rules ────────────────────────── */

export function offerErrors(
  offers: OfferDraft[],
  skus: LandingEditorSku[],
  t: (k: MessageKey) => string,
): string[] {
  if (!offers.length) return [];
  const prices = skus.map((s) => Number(s.price));
  const unit = prices[0];
  const out: string[] = [];
  if (!prices.every((p) => p === unit)) out.push(t("lp.offers.samePrice"));
  if (offers.length > 5) out.push(t("lp.offers.max"));
  const floor = Math.max(0, ...skus.map((s) => Number(s.floor ?? 0)));
  const sorted = [...offers].sort((a, b) => Number(a.qty) - Number(b.qty));
  let prev = unit;
  const seen = new Set<number>();
  for (const o of sorted) {
    const q = Number(o.qty);
    const total = Number(o.total);
    if (!Number.isInteger(q) || q < 2 || q > 20) {
      out.push(t("lp.offers.qty"));
      continue;
    }
    if (seen.has(q)) out.push(t("lp.offers.dupe").replace("{q}", String(q)));
    seen.add(q);
    if (!Number.isFinite(total) || total <= 0) {
      out.push(t("lp.offers.total").replace("{q}", String(q)));
      continue;
    }
    if (Number.isFinite(unit) && total >= unit * q) {
      out.push(t("lp.offers.notCheaper").replace("{q}", String(q)));
    }
    if (total <= prev)
      out.push(t("lp.offers.monotone").replace("{q}", String(q)));
    if (floor && total < floor * q) {
      out.push(
        t("lp.offers.floor")
          .replace("{q}", String(q))
          .replace("{min}", (floor * q).toFixed(2)),
      );
    }
    prev = total;
  }
  return out;
}

export function whatsappError(
  v: string,
  t: (k: MessageKey) => string,
): string | null {
  const s = v.trim();
  if (!s) return null;
  if (!/^[+\d\s\-()]+$/.test(s)) return t("lp.wa.invalid");
  const digits = s.replace(/\D/g, "").replace(/^00/, "");
  return digits.length < 8 || digits.length > 15 ? t("lp.wa.invalid") : null;
}

/* ── the editor ────────────────────────────────────────────────────────────── */

const FLAG_KEYS: Array<{
  key: keyof LandingFlags;
  label: MessageKey;
  hint: MessageKey;
}> = [
  { key: "trust", label: "lp.flag.trust", hint: "lp.flag.trust.hint" },
  { key: "reviews", label: "lp.flag.reviews", hint: "lp.flag.reviews.hint" },
  { key: "details", label: "lp.flag.details", hint: "lp.flag.details.hint" },
  { key: "urgency", label: "lp.flag.urgency", hint: "lp.flag.urgency.hint" },
  {
    key: "stickyBar",
    label: "lp.flag.stickyBar",
    hint: "lp.flag.stickyBar.hint",
  },
  {
    key: "tapToForm",
    label: "lp.flag.tapToForm",
    hint: "lp.flag.tapToForm.hint",
  },
  {
    key: "formFirst",
    label: "lp.flag.formFirst",
    hint: "lp.flag.formFirst.hint",
  },
  { key: "rail", label: "lp.flag.rail", hint: "lp.flag.rail.hint" },
];

export function ContentEditor({
  t,
  value,
  onChange,
  skus,
  currency,
  template,
  locale,
  slim = false,
}: {
  t: (k: MessageKey) => string;
  value: LandingContentState;
  onChange: (next: LandingContentState) => void;
  skus: LandingEditorSku[];
  currency: string;
  template: LandingTemplate | null;
  locale: LandingLocale;
  /** Store product form: only the PRODUCT's own content (quantity offers,
   *  free shipping / countdown, description blocks). Look, sections, trust,
   *  reviews, wording and checkout belong to the store, not to a product. */
  slim?: boolean;
}) {
  const set = <K extends keyof LandingContentState>(
    k: K,
    v: LandingContentState[K],
  ) => onChange({ ...value, [k]: v });
  const unit = Number(skus[0]?.price ?? 0);
  const offerErrs = offerErrors(value.offers, skus, t);
  const waErr = whatsappError(value.whatsapp, t);
  const cols = slim ? "grid-cols-[3.5rem_7rem_11rem_auto]" : "grid-cols-[5rem_1fr_1fr_auto]";
  const iconOptions = LANDING_ICONS.map((i) => ({ value: i, label: i }));
  // 085 — one group at a time instead of one very long scroll.
  const [part, setPart] = React.useState<ContentPart>("offers");

  return (
    <div className={slim ? "grid items-start gap-x-8 gap-y-4 lg:grid-cols-2" : "flex flex-col gap-5"}>
      {!slim ? <HubTabs<ContentPart>
        size="sm"
        value={part}
        onChange={setPart}
        tabs={[
          {
            key: "offers",
            label: t("lp.part.offers"),
            icon: Tags,
            badge: offerErrs.length || undefined,
          },
          { key: "look", label: t("lp.part.look"), icon: Paintbrush },
          { key: "content", label: t("lp.part.content"), icon: FileText },
          { key: "reviews", label: t("lp.part.reviews"), icon: Star },
          {
            key: "checkout",
            label: t("lp.part.checkout"),
            icon: MessageCircle,
            badge: waErr ? 1 : undefined,
          },
        ]}
      /> : null}
      {slim || part === "offers" ? (
        <>
          {/* ── Quantity offers ─────────────────────────────────────────────── */}
          <Section title={t("lp.offers.title")} hint={slim ? undefined : t("lp.offers.hint")}>
            <div className="flex flex-col gap-2">
              <div className={`grid ${cols} items-center gap-2 text-xs font-semibold text-[var(--text-body)]`}>
                <span>{t("lp.offers.qtyCol")}</span>
                <span>{t("lp.offers.totalCol")}</span>
                <span>{t("lp.offers.labelCol")}</span>
                <span />
              </div>
              <div className={`grid ${cols} items-center gap-2 text-sm text-[var(--text-body)]`}>
                <span>1</span>
                <span>
                  {unit ? formatMoney(unit.toFixed(2), currency) : "—"}
                </span>
                <span className="text-xs">{t("lp.offers.single")}</span>
                <span />
              </div>
              {value.offers.map((o, i) => {
                const q = Number(o.qty);
                const tot = Number(o.total);
                const per = q > 0 && tot > 0 ? (tot / q).toFixed(2) : null;
                return (
                  <div
                    key={i}
                    className={`grid ${cols} items-start gap-2`}
                  >
                    <input
                      inputMode="numeric"
                      className={controlClass(false)}
                      value={o.qty}
                      aria-label={t("lp.offers.qtyCol")}
                      onChange={(e) =>
                        set(
                          "offers",
                          value.offers.map((x, j) =>
                            j === i
                              ? { ...x, qty: e.target.value.replace(/\D/g, "") }
                              : x,
                          ),
                        )
                      }
                    />
                    <span className="flex flex-col gap-0.5">
                      <input
                        inputMode="decimal"
                        className={controlClass(false)}
                        value={o.total}
                        aria-label={t("lp.offers.totalCol")}
                        onChange={(e) =>
                          set(
                            "offers",
                            value.offers.map((x, j) =>
                              j === i ? { ...x, total: e.target.value } : x,
                            ),
                          )
                        }
                      />
                      {per ? (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {t("lp.offers.perPiece").replace(
                            "{v}",
                            formatMoney(per, currency),
                          )}
                        </span>
                      ) : null}
                    </span>
                    <input
                      className={controlClass(false)}
                      value={o.label}
                      maxLength={30}
                      placeholder={t("lp.offers.labelPh")}
                      aria-label={t("lp.offers.labelCol")}
                      onChange={(e) =>
                        set(
                          "offers",
                          value.offers.map((x, j) =>
                            j === i ? { ...x, label: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="h-9 px-2 text-xs font-medium text-danger hover:underline"
                      onClick={() =>
                        set(
                          "offers",
                          value.offers.filter((_, j) => j !== i),
                        )
                      }
                    >
                      {t("act.remove")}
                    </button>
                  </div>
                );
              })}
              {offerErrs.length ? (
                <ul className="flex flex-col gap-0.5 text-xs text-danger">
                  {[...new Set(offerErrs)].map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              ) : null}
              {value.offers.length < 5 ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onClick={() => {
                    const nextQty =
                      Math.max(
                        1,
                        ...value.offers.map((o) => Number(o.qty) || 1),
                      ) + 1;
                    const suggested = unit
                      ? Math.round(unit * nextQty * 0.85)
                      : 0;
                    set("offers", [
                      ...value.offers,
                      {
                        qty: String(nextQty),
                        total: suggested ? String(suggested) : "",
                        label: "",
                      },
                    ]);
                  }}
                >
                  {t("lp.offers.add")}
                </Button>
              ) : null}
            </div>
          </Section>
        </>
      ) : null}
      {!slim && part === "look" ? (
        <>
          {/* ── Look ────────────────────────────────────────────────────────── */}
          <Section title={t("lp.look.title")} hint={t("lp.look.hint")}>
            <div className="flex flex-wrap items-end gap-5">
              <ColorPick
                label={t("lp.look.brand")}
                value={value.theme.brand}
                onChange={(c) => set("theme", deriveTheme(c, value.theme.cta))}
              />
              <ColorPick
                label={t("lp.look.cta")}
                value={value.theme.cta}
                onChange={(c) =>
                  set("theme", deriveTheme(value.theme.brand, c))
                }
              />
              <span
                className="inline-flex h-10 items-center rounded-[var(--radius-md)] px-4 text-sm font-semibold text-white"
                style={{ background: value.theme.cta }}
              >
                {value.copy.submit || t("lp.look.preview")}
              </span>
            </div>
          </Section>

          {/* ── Sections ────────────────────────────────────────────────────── */}
          {template !== "flyer" ? (
            <Section
              title={t("lp.sections.title")}
              hint={t("lp.sections.hint")}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                {FLAG_KEYS.map((f) => (
                  <SwitchField
                    key={f.key}
                    label={t(f.label)}
                    hint={t(f.hint)}
                    value={value.flags[f.key]}
                    onChange={(v) =>
                      set("flags", { ...value.flags, [f.key]: v })
                    }
                  />
                ))}
              </div>
            </Section>
          ) : null}
        </>
      ) : null}
      {slim || part === "offers" ? (
        <>
          {/* ── Offer, delivery, countdown ──────────────────────────────────── */}
          <Section title={t("lp.offer.title")}>
            <div className={slim ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}>
              <SwitchField
                label={t("lp.offer.freeShipping")}
                hint={slim ? undefined : t("lp.offer.freeShipping.hint")}
                value={value.freeShipping}
                onChange={(v) => set("freeShipping", v)}
              />
              <DateTimeField
                label={t("lp.offer.endsAt")}
                name="offerEndsAt"
                hint={t("lp.offer.endsAt.hint")}
                value={value.offerEndsAt}
                onChange={(v) => {
                  // A countdown with an end is the only honest kind (041): picking
                  // a date switches the block on, clearing it switches it off.
                  onChange({
                    ...value,
                    offerEndsAt: v,
                    flags: { ...value.flags, urgency: Boolean(v) },
                  });
                }}
              />
            </div>
          </Section>
        </>
      ) : null}
      {slim || part === "content" ? (
        <>
          {/* ── Trust strip ─────────────────────────────────────────────────── */}
          {!slim ? <Section title={t("lp.trust.title")} hint={t("lp.trust.hint")}>
            <ListEditor
              t={t}
              items={value.trust}
              max={4}
              onChange={(v) => set("trust", v)}
              blank={{ icon: "shield", title: "", sub: "" }}
              render={(item, upd) => (
                <div className="grid flex-1 gap-2 sm:grid-cols-[8rem_1fr_1fr]">
                  <SelectField
                    label={t("lp.field.icon")}
                    value={item.icon}
                    onChange={(v) => upd({ ...item, icon: v })}
                    options={iconOptions}
                  />
                  <TextField
                    label={t("lp.field.heading")}
                    maxLength={80}
                    value={item.title}
                    onChange={(v) => upd({ ...item, title: v })}
                  />
                  <TextField
                    label={t("lp.field.subline")}
                    maxLength={120}
                    value={item.sub}
                    onChange={(v) => upd({ ...item, sub: v })}
                  />
                </div>
              )}
            />
          </Section> : null}

          {/* ── FAQ / details ───────────────────────────────────────────────── */}
          <Section className="lg:col-span-2" title={t("lp.details.title")} hint={slim ? undefined : t("lp.details.hint")}>
            <ListEditor
              t={t}
              items={value.details}
              max={12}
              onChange={(v) => set("details", v)}
              blank={{ icon: "help", title: "", html: "" }}
              render={(item, upd) => (
                <div className="grid flex-1 gap-2 sm:grid-cols-[8rem_1fr]">
                  <SelectField
                    label={t("lp.field.icon")}
                    value={item.icon}
                    onChange={(v) => upd({ ...item, icon: v })}
                    options={iconOptions}
                  />
                  <TextField
                    label={t("lp.field.heading")}
                    maxLength={120}
                    value={item.title}
                    onChange={(v) => upd({ ...item, title: v })}
                  />
                  <div className="sm:col-span-2">
                    <TextField
                      label={t("lp.field.body")}
                      multiline
                      rows={slim ? 2 : 3}
                      maxLength={4000}
                      value={htmlToText(item.html)}
                      onChange={(v) => upd({ ...item, html: textToHtml(v) })}
                    />
                  </div>
                </div>
              )}
            />
          </Section>
        </>
      ) : null}
      {!slim && part === "reviews" ? (
        <>
          {/* ── Reviews ─────────────────────────────────────────────────────── */}
          <Section title={t("lp.reviews.title")} hint={t("lp.reviews.hint")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label={t("lp.reviews.score")}
                maxLength={8}
                value={value.reviews.score}
                onChange={(v) => set("reviews", { ...value.reviews, score: v })}
                hint="4.8"
              />
              <TextField
                label={t("lp.reviews.count")}
                maxLength={16}
                value={value.reviews.count}
                onChange={(v) => set("reviews", { ...value.reviews, count: v })}
                hint="120"
              />
            </div>
            <ListEditor
              t={t}
              items={value.reviews.items}
              max={20}
              onChange={(items) => set("reviews", { ...value.reviews, items })}
              blank={{ name: "", text: "" }}
              render={(item, upd) => (
                <div className="grid flex-1 gap-2 sm:grid-cols-[12rem_1fr]">
                  <TextField
                    label={t("lp.reviews.name")}
                    maxLength={80}
                    value={item.name}
                    onChange={(v) => upd({ ...item, name: v })}
                  />
                  <TextField
                    label={t("lp.reviews.text")}
                    maxLength={500}
                    value={item.text}
                    onChange={(v) => upd({ ...item, text: v })}
                  />
                </div>
              )}
            />
          </Section>
        </>
      ) : null}
      {!slim && part === "content" ? (
        <>
          {/* ── Editorial (that template only) ──────────────────────────────── */}
          {template === "editorial" && value.editorial ? (
            <Section title={t("lp.editorial.title")}>
              <div className="grid gap-3">
                <TextField
                  label={t("lp.editorial.eyebrow")}
                  maxLength={80}
                  value={value.editorial.eyebrow}
                  onChange={(v) =>
                    set("editorial", { ...value.editorial!, eyebrow: v })
                  }
                />
                <TextField
                  label={t("lp.editorial.story")}
                  multiline
                  rows={4}
                  maxLength={1200}
                  value={value.editorial.story}
                  onChange={(v) =>
                    set("editorial", { ...value.editorial!, story: v })
                  }
                />
              </div>
            </Section>
          ) : null}
        </>
      ) : null}
      {!slim && part === "checkout" ? (
        <>
          {/* ── Wording ─────────────────────────────────────────────────────── */}
          <Section title={t("lp.copy.title")} hint={t("lp.copy.hint")}>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField
                label={t("lp.copy.orderTitle")}
                maxLength={80}
                value={value.copy.orderTitle ?? ""}
                onChange={(v) => set("copy", { ...value.copy, orderTitle: v })}
              />
              <TextField
                label={t("lp.copy.submit")}
                maxLength={40}
                value={value.copy.submit ?? ""}
                onChange={(v) => set("copy", { ...value.copy, submit: v })}
              />
              <TextField
                label={t("lp.copy.barCta")}
                maxLength={40}
                value={value.copy.barCta ?? ""}
                onChange={(v) => set("copy", { ...value.copy, barCta: v })}
              />
            </div>
          </Section>

          {/* ── After the order ─────────────────────────────────────────────── */}
          <Section title={t("lp.after.title")} hint={t("lp.after.hint")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label={t("lp.wa.label")}
                maxLength={24}
                mode="tel"
                value={value.whatsapp}
                onChange={(v) => set("whatsapp", v)}
                error={waErr ?? undefined}
                hint={t("lp.wa.hint")}
              />
              <TextField
                label={t("lp.after.thanks")}
                multiline
                rows={3}
                maxLength={500}
                value={value.thankYouMessage}
                onChange={(v) => set("thankYouMessage", v)}
                hint={t("lp.after.thanksHint")}
              />
              <div className="sm:col-span-2">
                <TextField
                  label={t("lp.after.footer")}
                  multiline
                  rows={2}
                  maxLength={1500}
                  value={value.footerText}
                  onChange={(v) => set("footerText", v)}
                />
              </div>
            </div>
          </Section>
        </>
      ) : null}
      {!slim ? (
        <p className="text-xs text-[var(--text-muted)]">
          {t("lp.content.locale").replace(
            "{l}",
            locale === "ar" ? "العربية" : "English",
          )}
        </p>
      ) : null}
    </div>
  );
}

/** True when the step may continue. */
export function contentValid(
  c: LandingContentState,
  skus: LandingEditorSku[],
  t: (k: MessageKey) => string,
): boolean {
  if (offerErrors(c.offers, skus, t).length) return false;
  if (whatsappError(c.whatsapp, t)) return false;
  if (c.trust.some((x) => !x.title.trim())) return false;
  if (c.details.some((x) => !x.title.trim())) return false;
  if (c.reviews.items.some((x) => !x.name.trim() || !x.text.trim()))
    return false;
  if (c.offerEndsAt && new Date(c.offerEndsAt).getTime() <= Date.now())
    return false;
  return true;
}

export function Section({
  title,
  hint,
  className,
  children,
}: {
  title: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`flex flex-col gap-2 ${className ?? ""}`}>
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {title}
        </h3>
        {hint ? (
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{hint}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function ColorPick({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-body)]">
      {label}
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-12 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent p-0.5"
        />
        <code className="text-xs">{value}</code>
      </span>
    </label>
  );
}

export function ListEditor<T>({
  t,
  items,
  max,
  onChange,
  blank,
  render,
}: {
  t: (k: MessageKey) => string;
  items: T[];
  max: number;
  onChange: (next: T[]) => void;
  blank: T;
  render: (item: T, update: (next: T) => void) => React.ReactNode;
}) {
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-3">
      {items.map((item, i) => (
        <div
          key={i}
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border)] p-3"
        >
          {render(item, (nextItem) =>
            onChange(items.map((x, j) => (j === i ? nextItem : x))),
          )}
          <div className="flex shrink-0 flex-col gap-1 pt-6">
            <button
              type="button"
              className="text-xs hover:underline"
              aria-label="↑"
              onClick={() => move(i, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="text-xs hover:underline"
              aria-label="↓"
              onClick={() => move(i, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className="text-xs font-medium text-danger hover:underline"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
            >
              {t("act.remove")}
            </button>
          </div>
        </div>
      ))}
      {items.length < max ? (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange([...items, blank])}
        >
          {t("lp.list.add")}
        </Button>
      ) : null}
    </div>
  );
}
