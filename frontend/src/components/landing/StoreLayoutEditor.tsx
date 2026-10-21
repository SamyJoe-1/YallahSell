"use client";

import * as React from "react";
import { SelectField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import type { MessageKey } from "@/lib/i18n";
import type {
  StoreCategory,
  StoreLayout,
  StoreSection,
  StoreSectionType,
  StoreSlide,
} from "@/lib/api/landing";
import { ColorPick, ListEditor, Section } from "./ContentEditor";

/**
 * 084 — the store HOME-PAGE builder.
 *
 * Every block of the storefront home is here, in the order it renders:
 * announcement bar, hero slider, trust strip, then a free list of sections
 * (best sellers, new arrivals, category circles, a product row per category,
 * one or two promo banners, testimonials). A store that was never edited
 * shows its GENERATED layout here — the seller starts from a finished page
 * and changes what he wants, never from a blank canvas.
 *
 * The server re-validates all of it (`assertLayout`): links must stay inside
 * the store or be https, images must be uploads, category rows must point at
 * a category one of his live products is in.
 */

const SECTION_TYPES: StoreSectionType[] = [
  "best_sellers",
  "new_arrivals",
  "categories",
  "category_row",
  "banner",
  "double_banner",
  "features",
  "testimonials",
];

const FEATURE_ICONS = [
  "shield",
  "truck",
  "cash",
  "chat",
  "star",
  "return",
  "bolt",
  "gift",
  "box",
  "lock",
];

const SECTION_LABEL: Record<StoreSectionType, MessageKey> = {
  best_sellers: "store.sec.best_sellers",
  new_arrivals: "store.sec.new_arrivals",
  categories: "store.sec.categories",
  category_row: "store.sec.category_row",
  banner: "store.sec.banner",
  double_banner: "store.sec.double_banner",
  features: "store.sec.features",
  testimonials: "store.sec.testimonials",
};

const blankSlide = (): StoreSlide => ({
  image: "",
  title: "",
  subtitle: "",
  cta: "",
  href: "",
});

export function StoreLayoutEditor({
  t,
  value,
  onChange,
  categories,
  storeSlug,
  part,
}: {
  t: (k: MessageKey) => string;
  value: StoreLayout;
  onChange: (next: StoreLayout) => void;
  categories: StoreCategory[];
  storeSlug: string;
  /** 085 — render ONE group (the hub's Design sub-tabs); omitted = all. */
  part?: StoreLayoutPart;
}) {
  const show = (p: StoreLayoutPart) => !part || part === p;
  const set = <K extends keyof StoreLayout>(k: K, v: StoreLayout[K]) =>
    onChange({ ...value, [k]: v, generated: false });
  const catOptions = categories.map((c) => ({
    value: String(c.id),
    label: `${c.name} (${c.count})`,
  }));
  const linkHint = `/s/${storeSlug || "…"}/c/all`;

  return (
    <div className="flex flex-col gap-7">
      {value.generated ? (
        <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-body)]">
          {t("store.layout.generated")}
        </p>
      ) : null}

      {show("look") ? (
        <Section
          title={t("store.layout.look")}
          hint={t("store.layout.lookHint")}
        >
          <div className="flex flex-wrap items-end gap-6">
            <ColorPick
              label={t("store.layout.buttonColor")}
              value={value.buttonColor}
              onChange={(c) => set("buttonColor", c)}
            />
            <ColorPick
              label={t("store.layout.accentColor")}
              value={value.accentColor}
              onChange={(c) => set("accentColor", c)}
            />
          </div>
          <TextField
            label={t("store.layout.announcement")}
            maxLength={120}
            value={value.announcement ?? ""}
            onChange={(v) => set("announcement", v)}
            hint={t("store.layout.announcementHint")}
          />
        </Section>
      ) : null}

      {show("hero") ? (
        <Section
          title={t("store.layout.hero")}
          hint={t("store.layout.heroHint")}
        >
          <ListEditor<StoreSlide>
            t={t}
            items={value.heroSlides}
            max={6}
            onChange={(v) => set("heroSlides", v)}
            blank={blankSlide()}
            render={(s, upd) => (
              <SlideFields t={t} slide={s} onChange={upd} linkHint={linkHint} />
            )}
          />
        </Section>
      ) : null}

      {show("features") ? (
        <Section
          title={t("store.layout.features")}
          hint={t("store.layout.featuresHint")}
        >
          <ListEditor
            t={t}
            items={value.features}
            max={6}
            onChange={(v) => set("features", v)}
            blank={{ icon: "shield", title: "", sub: "" }}
            render={(f, upd) => (
              <div className="grid flex-1 gap-2 sm:grid-cols-[8rem_1fr_1fr]">
                <SelectField
                  label={t("lp.field.icon")}
                  value={f.icon}
                  onChange={(v) => upd({ ...f, icon: v })}
                  options={FEATURE_ICONS.map((i) => ({ value: i, label: i }))}
                />
                <TextField
                  label={t("lp.field.heading")}
                  maxLength={60}
                  value={f.title}
                  onChange={(v) => upd({ ...f, title: v })}
                />
                <TextField
                  label={t("lp.field.subline")}
                  maxLength={100}
                  value={f.sub}
                  onChange={(v) => upd({ ...f, sub: v })}
                />
              </div>
            )}
          />
        </Section>
      ) : null}

      {show("sections") ? (
        <Section
          title={t("store.layout.sections")}
          hint={t("store.layout.sectionsHint")}
        >
          <ListEditor<StoreSection>
            t={t}
            items={value.sections}
            max={30}
            onChange={(v) => set("sections", v)}
            blank={{
              type: "best_sellers",
              title: "",
              subtitle: "",
              limit: 6,
              banners: [],
            }}
            render={(s, upd) => (
              <div className="grid flex-1 gap-2">
                <div className="grid gap-2 sm:grid-cols-3">
                  <SelectField
                    label={t("store.layout.sectionType")}
                    value={s.type}
                    onChange={(v) => {
                      const type = v as StoreSectionType;
                      const need =
                        type === "banner"
                          ? 1
                          : type === "double_banner"
                            ? 2
                            : 0;
                      const banners = [...(s.banners ?? [])].slice(0, need);
                      while (banners.length < need) banners.push(blankSlide());
                      upd({
                        ...s,
                        type,
                        banners,
                        categoryId:
                          type === "category_row"
                            ? (s.categoryId ?? categories[0]?.id ?? null)
                            : null,
                      });
                    }}
                    options={SECTION_TYPES.map((x) => ({
                      value: x,
                      label: t(SECTION_LABEL[x]),
                    }))}
                  />
                  {s.type === "category_row" ? (
                    <SelectField
                      label={t("col.category")}
                      value={s.categoryId ? String(s.categoryId) : ""}
                      onChange={(v) => upd({ ...s, categoryId: Number(v) })}
                      options={catOptions}
                    />
                  ) : null}
                  {["best_sellers", "new_arrivals", "category_row"].includes(
                    s.type,
                  ) ? (
                    <SelectField
                      label={t("store.layout.limit")}
                      value={String(s.limit ?? 6)}
                      onChange={(v) => upd({ ...s, limit: Number(v) })}
                      options={[4, 6, 8, 12].map((n) => ({
                        value: String(n),
                        label: String(n),
                      }))}
                    />
                  ) : null}
                </div>
                {!["banner", "double_banner", "features"].includes(s.type) ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <TextField
                      label={t("store.layout.sectionTitle")}
                      maxLength={80}
                      value={s.title ?? ""}
                      onChange={(v) => upd({ ...s, title: v })}
                      hint={t("store.layout.sectionTitleHint")}
                    />
                    {s.type !== "categories" && s.type !== "testimonials" ? (
                      <TextField
                        label={t("store.layout.linkLabel")}
                        maxLength={80}
                        value={s.subtitle ?? ""}
                        onChange={(v) => upd({ ...s, subtitle: v })}
                      />
                    ) : null}
                  </div>
                ) : null}
                {(s.banners ?? []).map((b, i) => (
                  <div
                    key={i}
                    className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-2"
                  >
                    <SlideFields
                      t={t}
                      slide={b}
                      linkHint={linkHint}
                      onChange={(nb) =>
                        upd({
                          ...s,
                          banners: (s.banners ?? []).map((x, j) =>
                            j === i ? nb : x,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          />
        </Section>
      ) : null}

      {show("testimonials") ? (
        <Section
          title={t("store.layout.testimonials")}
          hint={t("store.layout.testimonialsHint")}
        >
          <ListEditor
            t={t}
            items={value.testimonials}
            max={20}
            onChange={(v) => set("testimonials", v)}
            blank={{ name: "", text: "", rating: 5 }}
            render={(r, upd) => (
              <div className="grid flex-1 gap-2 sm:grid-cols-[12rem_6rem_1fr]">
                <TextField
                  label={t("lp.reviews.name")}
                  maxLength={80}
                  value={r.name}
                  onChange={(v) => upd({ ...r, name: v })}
                />
                <SelectField
                  label="★"
                  value={String(r.rating)}
                  onChange={(v) => upd({ ...r, rating: Number(v) })}
                  options={[5, 4, 3, 2, 1].map((n) => ({
                    value: String(n),
                    label: "★".repeat(n),
                  }))}
                />
                <TextField
                  label={t("lp.reviews.text")}
                  maxLength={400}
                  value={r.text}
                  onChange={(v) => upd({ ...r, text: v })}
                />
              </div>
            )}
          />
        </Section>
      ) : null}

      {show("socials") ? (
        <Section
          title={t("store.layout.socials")}
          hint={t("store.layout.socialsHint")}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                "instagram",
                "tiktok",
                "snapchat",
                "x",
                "facebook",
                "youtube",
              ] as const
            ).map((k) => (
              <TextField
                key={k}
                label={k}
                maxLength={200}
                value={value.socials[k] ?? ""}
                onChange={(v) => set("socials", { ...value.socials, [k]: v })}
                hint="https://…"
              />
            ))}
          </div>
        </Section>
      ) : null}
    </div>
  );
}

export type StoreLayoutPart =
  "look" | "hero" | "features" | "sections" | "testimonials" | "socials";

function SlideFields({
  t,
  slide,
  onChange,
  linkHint,
}: {
  t: (k: MessageKey) => string;
  slide: StoreSlide;
  onChange: (s: StoreSlide) => void;
  linkHint: string;
}) {
  return (
    <div className="grid flex-1 gap-2 sm:grid-cols-[14rem_1fr]">
      <MediaInput
        label={t("store.layout.image")}
        folder="landing"
        value={slide.image}
        onChange={(url) => onChange({ ...slide, image: url })}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <TextField
          label={t("store.layout.eyebrow")}
          maxLength={60}
          value={slide.eyebrow ?? ""}
          onChange={(v) => onChange({ ...slide, eyebrow: v })}
        />
        <TextField
          label={t("store.layout.slideTitle")}
          maxLength={120}
          value={slide.title ?? ""}
          onChange={(v) => onChange({ ...slide, title: v })}
        />
        <TextField
          label={t("store.layout.slideSub")}
          maxLength={200}
          value={slide.subtitle ?? ""}
          onChange={(v) => onChange({ ...slide, subtitle: v })}
        />
        <TextField
          label={t("store.layout.cta")}
          maxLength={40}
          value={slide.cta ?? ""}
          onChange={(v) => onChange({ ...slide, cta: v })}
        />
        <div className="sm:col-span-2">
          <TextField
            label={t("store.layout.href")}
            maxLength={300}
            value={slide.href ?? ""}
            onChange={(v) => onChange({ ...slide, href: v })}
            hint={linkHint}
          />
        </div>
      </div>
    </div>
  );
}

/** The payload the API takes: the layout minus the read-only `generated` flag, empty strings dropped. */
export function layoutPayload(l: StoreLayout): Omit<StoreLayout, "generated"> {
  const s = (v?: string | null) => (v && v.trim() ? v.trim() : undefined);
  const slide = (x: StoreSlide): StoreSlide => ({
    image: x.image,
    eyebrow: s(x.eyebrow),
    title: s(x.title),
    subtitle: s(x.subtitle),
    cta: s(x.cta),
    href: s(x.href),
  });
  return {
    announcement: s(l.announcement),
    heroSlides: l.heroSlides.filter((x) => x.image).map(slide),
    features: l.features
      .filter((f) => f.title.trim())
      .map((f) => ({ icon: f.icon, title: f.title.trim(), sub: f.sub.trim() })),
    sections: l.sections.map((x) => ({
      type: x.type,
      title: s(x.title),
      subtitle: s(x.subtitle),
      categoryId:
        x.type === "category_row" ? (x.categoryId ?? undefined) : undefined,
      limit: x.limit ?? undefined,
      banners: (x.banners ?? []).filter((b) => b.image).map(slide),
    })),
    testimonials: l.testimonials.filter((r) => r.name.trim() && r.text.trim()),
    socials: Object.fromEntries(
      Object.entries(l.socials).map(([k, v]) => [k, s(v)]),
    ),
    buttonColor: l.buttonColor,
    accentColor: l.accentColor,
  };
}

/** Client mirror of the server's checks — the save button stays off until these pass. */
export function layoutErrors(l: StoreLayout): boolean {
  return l.sections.some(
    (x) =>
      (x.type === "banner" && !(x.banners ?? []).some((b) => b.image)) ||
      (x.type === "double_banner" &&
        (x.banners ?? []).filter((b) => b.image).length < 2) ||
      (x.type === "category_row" && !x.categoryId),
  );
}
