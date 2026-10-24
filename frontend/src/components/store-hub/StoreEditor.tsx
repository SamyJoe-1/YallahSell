"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Image as ImageIcon,
  LayoutList,
  LayoutTemplate,
  Megaphone,
  MessageSquareQuote,
  Monitor,
  Palette,
  Plus,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { SelectField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { layoutErrors, layoutPayload, SECTION_IMAGES, sectionError } from "./store-layout";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";
import { friendlyMessage } from "@/lib/useResource";
import {
  fetchStorePreview,
  saveStore,
  type StoreLayout,
  type StorePreviewDoc,
  type StoreSection,
  type StoreSectionType,
  type StoreSettings,
  type StoreSlide,
} from "@/lib/api/landing";
import { draftFrom, saveInput } from "./store-draft";
import { THEMES, type ThemePreset } from "./themes";
import { ThemeThumb } from "./ThemePicker";

/**
 * 088 — the STORE EDITOR: one full-screen place to make the shop look right.
 *
 *   left  — eight short groups, one open at a time: Theme · Logo & colours ·
 *           Announcement · Banners · Home sections · Trust strip · Reviews ·
 *           Social links. Opening a group (or a section in it) scrolls the
 *           preview to that part of the page.
 *   right — the REAL storefront (`<storefront>/s/preview`, the same frame and
 *           home components shoppers get) in an iframe, redrawn on every
 *           keystroke from the saved store + the unsaved edits, in a desktop
 *           or phone frame.
 *   top   — back, desktop/phone, open store, discard, one Save.
 *
 * Nothing is saved until Save; the preview never touches the live store.
 * The preview document comes from `storePreview` (works while the store is
 * still in review); edits are merged into it here and posted to the frame,
 * which accepts messages only from the dashboard origin.
 */

const PREVIEW_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001").origin;
  } catch {
    return "http://localhost:3001";
  }
})();

type PanelKey = "theme" | "brand" | "announce" | "hero" | "sections" | "features" | "reviews" | "socials";

interface Brand {
  theme: string;
  brandColor: string;
  name: string;
  tagline: string;
  logoUrl: string;
}

const SECTION_TYPES: StoreSectionType[] = [
  "best_sellers",
  "new_arrivals",
  "category_row",
  "product_tabs",
  "categories",
  "slider",
  "banner",
  "double_banner",
  "triple_banner",
  "image_tiles",
  "brands",
  "story",
  "rich_text",
  "faq",
  "countdown",
  "features",
  "testimonials",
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
  slider: "store.sec.slider",
  triple_banner: "store.sec.triple_banner",
  brands: "store.sec.brands",
  image_tiles: "store.sec.image_tiles",
  story: "store.sec.story",
  rich_text: "store.sec.rich_text",
  faq: "store.sec.faq",
  countdown: "store.sec.countdown",
  product_tabs: "store.sec.product_tabs",
};
/**
 * 089 — the blocks each theme's reference store is built from, offered first
 * in "Add section" (every block works in every theme; these are the ones that
 * make the theme look like itself).
 */
const THEME_BLOCKS: Record<string, StoreSectionType[]> = {
  classic: ["best_sellers", "categories", "category_row", "banner", "double_banner", "features", "testimonials"],
  moonlight: ["categories", "best_sellers", "banner", "new_arrivals", "brands", "category_row", "testimonials"],
  heritage: ["best_sellers", "slider", "categories", "image_tiles", "story", "features", "rich_text"],
  blossom: ["slider", "features", "categories", "product_tabs", "brands", "double_banner", "faq", "testimonials"],
  coral: ["countdown", "best_sellers", "image_tiles", "categories", "banner", "features", "faq"],
  emerald: ["best_sellers", "banner", "triple_banner", "product_tabs", "slider", "features"],
  petal: ["features", "categories", "banner", "best_sellers", "slider", "category_row", "testimonials"],
  blush: ["categories", "triple_banner", "best_sellers", "category_row", "brands", "features", "faq", "testimonials"],
  velvet: ["image_tiles", "best_sellers", "features", "story", "banner", "testimonials"],
  deals: ["categories", "best_sellers", "new_arrivals", "category_row", "countdown", "brands"],
};
/** The panel a section opens when clicked in the preview. */
const SECTION_PANEL: Partial<Record<StoreSectionType, PanelKey>> = {
  features: "features",
  testimonials: "reviews",
};
const FEATURE_ICONS = ["shield", "truck", "cash", "chat", "star", "return", "bolt", "gift", "box", "lock"];
const SOCIALS = ["instagram", "tiktok", "snapchat", "x", "facebook", "youtube"] as const;
const blankSlide = (): StoreSlide => ({ image: "", title: "", subtitle: "", cta: "", href: "" });

export function StoreEditor({
  s,
  merchantId,
  onSaved,
  onClose,
}: {
  s: StoreSettings;
  merchantId?: string;
  onSaved: (next: StoreSettings) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [base, setBase] = React.useState<StorePreviewDoc | null>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [brand, setBrand] = React.useState<Brand>(() => brandFrom(s));
  const [layout, setLayout] = React.useState<StoreLayout>(s.layout);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState<PanelKey | null>("theme");
  const [device, setDevice] = React.useState<"desktop" | "mobile">("desktop");
  const [mobileView, setMobileView] = React.useState<"edit" | "preview">("edit");
  /** 089 — the section row open in "Home page sections" (also set by a click in the preview). */
  const [sectionRow, setSectionRow] = React.useState<number | null>(null);
  const panelRefs = React.useRef<Partial<Record<PanelKey, HTMLDivElement | null>>>({});
  const registerPanel = React.useCallback((k: PanelKey, el: HTMLDivElement | null) => {
    panelRefs.current[k] = el;
  }, []);

  React.useEffect(() => {
    let live = true;
    fetchStorePreview(merchantId)
      .then((d) => live && setBase(d))
      .catch(() => live && setLoadFailed(true));
    return () => {
      live = false;
    };
  }, [merchantId]);

  const editBrand = (patch: Partial<Brand>) => {
    setBrand((b) => ({ ...b, ...patch }));
    setDirty(true);
  };
  const editLayout = (patch: Partial<StoreLayout>) => {
    setLayout((l) => ({ ...l, ...patch, generated: false }));
    setDirty(true);
  };

  /* ── the preview document: saved store + unsaved edits ─────────────────── */
  const doc = React.useMemo<StorePreviewDoc | null>(() => {
    if (!base) return null;
    const keepImage = (x: StoreSlide) => Boolean(x.image);
    return {
      ...base,
      name: brand.name.trim() || base.name,
      mark: (brand.name.trim() || base.name).slice(0, 1),
      tagline: brand.tagline.trim() || null,
      logoUrl: brand.logoUrl || null,
      brandColor: brand.brandColor,
      theme: brand.theme,
      layout: {
        ...layout,
        heroSlides: layout.heroSlides.filter(keepImage),
        sections: layout.sections.map((x) => ({ ...x, banners: (x.banners ?? []).filter(keepImage) })),
        testimonials: layout.testimonials.filter((r) => r.name.trim() && r.text.trim()),
        features: layout.features.filter((f) => f.title.trim()),
      },
    };
  }, [base, brand, layout]);

  /* ── the frame ─────────────────────────────────────────────────────────── */
  const frame = React.useRef<HTMLIFrameElement | null>(null);
  const pickRef = React.useRef<(p: { panel?: string; index?: number }) => void>(() => {});
  const ready = React.useRef(false);
  const docRef = React.useRef(doc);
  React.useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  const labels = React.useMemo(() => {
    const out: Record<string, string> = {
      hero: t("hub.ed.p.hero"),
      brand: t("hub.ed.p.brand"),
      announce: t("hub.ed.p.announce"),
      socials: t("hub.ed.p.socials"),
      features: t("hub.ed.p.features"),
    };
    for (const k of SECTION_TYPES) out[k] = t(SECTION_LABEL[k]);
    return out;
  }, [t]);
  const labelsRef = React.useRef(labels);
  React.useEffect(() => {
    labelsRef.current = labels;
  }, [labels]);

  const post = React.useCallback((msg: unknown) => {
    const w = frame.current?.contentWindow;
    if (w && ready.current) w.postMessage(msg, PREVIEW_ORIGIN);
  }, []);

  React.useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== PREVIEW_ORIGIN || e.source !== frame.current?.contentWindow) return;
      if ((e.data as { type?: string } | null)?.type === "st-preview-ready") {
        ready.current = true;
        if (docRef.current) post({ type: "st-preview", store: docRef.current, labels: labelsRef.current });
      }
      // 089 — the seller clicked a part of the preview: open its editor.
      const d = e.data as { type?: string; pick?: { panel?: string; index?: number } } | null;
      if (d?.type === "st-preview-pick" && d.pick) pickRef.current(d.pick);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [post]);

  // Coalesce bursts of keystrokes into one redraw per frame.
  React.useEffect(() => {
    if (!doc) return;
    const id = requestAnimationFrame(() => post({ type: "st-preview", store: doc, labels }));
    return () => cancelAnimationFrame(id);
  }, [doc, labels, post]);

  const focus = React.useCallback((target: string | number) => post({ type: "st-preview-focus", target }), [post]);

  /* ── save / leave ──────────────────────────────────────────────────────── */
  const invalid = brand.name.trim().length < 2 || layoutErrors(layout);
  const save = async () => {
    setBusy(true);
    try {
      const next = await saveStore(
        saveInput(
          {
            ...draftFrom(s),
            theme: brand.theme,
            brandColor: brand.brandColor,
            name: brand.name,
            tagline: brand.tagline,
            logoUrl: brand.logoUrl,
          },
          s,
          merchantId,
          { layout: layoutPayload(layout) },
        ),
      );
      notify.success(t("store.saved"));
      setDirty(false);
      setLayout(next.layout);
      setBrand(brandFrom(next));
      onSaved(next);
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };
  const discard = () => {
    setBrand(brandFrom(s));
    setLayout(s.layout);
    setDirty(false);
  };
  const leave = () => {
    if (dirty && !window.confirm(t("hub.ed.leave"))) return;
    onClose();
  };

  // Unsaved edits survive neither a closed tab nor a reload — say so.
  React.useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Escape closes the editor (with the same unsaved-changes check).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement)?.closest("input,textarea,select")) leave();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const toggle = (k: PanelKey) => {
    setOpen((o) => (o === k ? null : k));
    if (k === "hero" || k === "announce" || k === "brand" || k === "theme") focus("hero");
    if (k === "features") {
      const i = layout.sections.findIndex((x) => x.type === "features");
      if (i >= 0) focus(i);
    }
    if (k === "reviews") {
      const i = layout.sections.findIndex((x) => x.type === "testimonials");
      if (i >= 0) focus(i);
    }
  };

  // 089 — click-to-edit: open the group (and section) the seller clicked in
  // the preview, bring it into view, and on a phone switch to the form.
  const pick = (p: { panel?: string; index?: number }) => {
    const panels: PanelKey[] = ["theme", "brand", "announce", "hero", "sections", "features", "reviews", "socials"];
    let panel = panels.includes(p.panel as PanelKey) ? (p.panel as PanelKey) : null;
    if (!panel) return;
    if (panel === "sections" && typeof p.index === "number") {
      const type = layout.sections[p.index]?.type;
      const own = type ? SECTION_PANEL[type] : undefined;
      if (own) panel = own;
      else setSectionRow(p.index);
    }
    setOpen(panel);
    setMobileView("edit");
    const target = panel;
    requestAnimationFrame(() =>
      panelRefs.current[target]?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };
  React.useEffect(() => {
    pickRef.current = pick;
  });

  // Portalled to <body>: the dashboard shell's sidebar and transformed
  // containers would otherwise sit above (or clip) a fixed overlay.
  const host = React.useSyncExternalStore(
    noopSubscribe,
    () => document.body,
    () => null,
  );
  React.useEffect(() => {
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, []);
  if (!host) return null;

  /* ── render ────────────────────────────────────────────────────────────── */
  return createPortal(
    <div className="fixed inset-0 z-[200] flex flex-col bg-[var(--bg)]" role="dialog" aria-modal="true" aria-label={t("hub.ed.title")}>
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 sm:px-4">
        <button
          type="button"
          onClick={leave}
          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-sm font-medium text-[var(--text-body)] hover:bg-[var(--surface-muted)]"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          <span className="hidden sm:inline">{t("hub.ed.back")}</span>
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[var(--text-strong)]">{t("hub.ed.title")}</p>
          <p className="truncate text-[11px] text-[var(--text-muted)]">
            {dirty ? (
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <span className="h-1.5 w-1.5 rounded-full bg-current" /> {t("hub.ed.unsaved")}
              </span>
            ) : (
              t("hub.ed.allSaved")
            )}
          </p>
        </div>

        <div className="mx-auto hidden items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-1 lg:flex">
          {(
            [
              ["desktop", Monitor, "hub.ed.desktop"],
              ["mobile", Smartphone, "hub.ed.mobile"],
            ] as const
          ).map(([k, Icon, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={device === k}
              onClick={() => setDevice(k)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-[calc(var(--radius-md)-4px)] px-3 text-xs font-medium transition",
                device === k
                  ? "bg-[var(--surface)] text-[var(--text-strong)] shadow-sm"
                  : "text-[var(--text-body)] hover:text-[var(--text-strong)]",
              )}
            >
              <Icon className="h-4 w-4" /> {t(label)}
            </button>
          ))}
        </div>

        <div className="ms-auto flex items-center gap-2 lg:ms-0">
          {s.publicUrl ? (
            <a
              href={s.publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden h-9 items-center gap-1.5 rounded-[var(--radius-md)] px-3 text-sm text-[var(--text-body)] hover:bg-[var(--surface-muted)] sm:inline-flex"
            >
              <ExternalLink className="h-4 w-4" /> {t("hub.ed.open")}
            </a>
          ) : null}
          {dirty ? (
            <Button variant="ghost" size="sm" onClick={discard} disabled={busy}>
              {t("hub.ed.discard")}
            </Button>
          ) : null}
          <Button size="sm" loading={busy} disabled={!dirty || invalid} onClick={() => void save()}>
            {t("store.save")}
          </Button>
        </div>
      </header>

      {/* Phone/tablet: switch between the form and the preview. */}
      <div className="flex shrink-0 border-b border-[var(--border)] bg-[var(--surface)] lg:hidden">
        {(["edit", "preview"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setMobileView(k)}
            className={cn(
              "flex-1 py-2.5 text-sm font-medium",
              mobileView === k ? "border-b-2 border-[var(--brand)] text-[var(--text-strong)]" : "text-[var(--text-muted)]",
            )}
          >
            {t(k === "edit" ? "hub.ed.edit" : "hub.ed.preview")}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[400px_1fr]">
        {/* ── Controls ── */}
        <aside
          className={cn(
            "min-h-0 overflow-y-auto border-[var(--border)] bg-[var(--surface)] lg:block lg:border-e",
            mobileView === "edit" ? "block" : "hidden",
          )}
        >
          {invalid && dirty ? (
            <p className="m-3 rounded-[var(--radius-md)] bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              {t("hub.ed.fix")}
            </p>
          ) : null}

          <Group register={registerPanel} k="theme" open={open} toggle={toggle} icon={LayoutTemplate} title={t("hub.ed.p.theme")} summary={t(`hub.theme.${themeKey(brand.theme)}` as MessageKey)}>
            <div className="grid grid-cols-2 gap-2.5">
              {THEMES.map((th) => (
                <ThemeCard
                  key={th.id}
                  th={th}
                  on={th.id === brand.theme}
                  current={th.id === s.theme}
                  t={t}
                  onPick={() => {
                    if (th.id === brand.theme) return;
                    editBrand({ theme: th.id, brandColor: th.brand });
                    editLayout({ buttonColor: th.button, accentColor: th.accent });
                  }}
                />
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-5 text-[var(--text-muted)]">{t("hub.theme.colors")}</p>
          </Group>

          <Group register={registerPanel} k="brand" open={open} toggle={toggle} icon={Palette} title={t("hub.ed.p.brand")} summary={brand.name}>
            <div className="flex flex-col gap-3">
              <MediaInput label={t("store.logo")} folder="landing" value={brand.logoUrl} onChange={(v) => editBrand({ logoUrl: v })} />
              <TextField label={t("store.name")} required maxLength={120} value={brand.name} onChange={(v) => editBrand({ name: v })} />
              <TextField label={t("store.tagline")} maxLength={200} value={brand.tagline} onChange={(v) => editBrand({ tagline: v })} />
              <div className="grid grid-cols-3 gap-2">
                <Swatch label={t("hub.ed.brandColor")} value={brand.brandColor} onChange={(v) => editBrand({ brandColor: v })} />
                <Swatch label={t("store.layout.buttonColor")} value={layout.buttonColor} onChange={(v) => editLayout({ buttonColor: v })} />
                <Swatch label={t("store.layout.accentColor")} value={layout.accentColor} onChange={(v) => editLayout({ accentColor: v })} />
              </div>
            </div>
          </Group>

          <Group register={registerPanel} k="announce" open={open} toggle={toggle} icon={Megaphone} title={t("hub.ed.p.announce")} summary={layout.announcement || "—"}>
            <TextField
              label={t("store.layout.announcement")}
              maxLength={120}
              value={layout.announcement ?? ""}
              onChange={(v) => editLayout({ announcement: v })}
              hint={t("store.layout.announcementHint")}
            />
          </Group>

          <Group
            register={registerPanel}
            k="hero"
            open={open}
            toggle={toggle}
            icon={ImageIcon}
            title={t("hub.ed.p.hero")}
            summary={String(layout.heroSlides.length)}
          >
            {layout.heroSlides.length === 0 ? (
              <p className="mb-3 text-xs text-[var(--text-muted)]">{t("hub.ed.noBanner")}</p>
            ) : null}
            <Rows
              items={layout.heroSlides}
              onChange={(v) => editLayout({ heroSlides: v })}
              label={(_, i) => `${t("hub.ed.banner")} ${i + 1}`}
              onOpen={() => focus("hero")}
              t={t}
              render={(sl, upd) => <SlideForm t={t} slide={sl} onChange={upd} slug={s.slug ?? ""} />}
            />
            {layout.heroSlides.length < 6 ? (
              <AddButton onClick={() => editLayout({ heroSlides: [...layout.heroSlides, blankSlide()] })}>
                {t("hub.ed.addBanner")}
              </AddButton>
            ) : null}
          </Group>

          <Group
            register={registerPanel}
            k="sections"
            open={open}
            toggle={toggle}
            icon={LayoutList}
            title={t("hub.ed.p.sections")}
            summary={String(layout.sections.length)}
          >
            <Rows
              items={layout.sections}
              onChange={(v) => editLayout({ sections: v })}
              label={(x) => (x.title ? `${t(SECTION_LABEL[x.type])} · ${x.title}` : t(SECTION_LABEL[x.type]))}
              warn={(x) => (sectionError(x) ? t(`hub.ed.need.${sectionError(x)}` as MessageKey) : null)}
              openRow={sectionRow}
              setOpenRow={setSectionRow}
              onOpen={(i) => focus(i)}
              t={t}
              render={(x, upd) => (
                <SectionForm t={t} section={x} onChange={upd} categories={s.categories} slug={s.slug ?? ""} />
              )}
            />
            <AddSection
              t={t}
              recommended={THEME_BLOCKS[brand.theme] ?? THEME_BLOCKS.classic}
              themeName={t(`hub.theme.${themeKey(brand.theme)}` as MessageKey)}
              onAdd={(type) => {
                const range = SECTION_IMAGES[type];
                const need = range ? (range[0] === range[1] ? range[0] : 1) : 0;
                const next = [
                  ...layout.sections,
                  {
                    type,
                    title: "",
                    subtitle: "",
                    limit: 8,
                    categoryId: type === "category_row" ? (s.categories[0]?.id ?? null) : null,
                    banners: Array.from({ length: need }, blankSlide),
                    text: "",
                    faq: type === "faq" ? [{ q: "", a: "" }] : [],
                    endsAt: type === "countdown" ? new Date(Date.now() + 3 * 86_400_000).toISOString() : null,
                    cta: "",
                    href: "",
                  },
                ];
                editLayout({ sections: next });
                // Open the new block straight away and show it in the preview.
                setSectionRow(next.length - 1);
                window.setTimeout(() => focus(next.length - 1), 120);
              }}
            />
          </Group>

          <Group register={registerPanel} k="features" open={open} toggle={toggle} icon={ShieldCheck} title={t("hub.ed.p.features")} summary={String(layout.features.length)}>
            <Rows
              items={layout.features}
              onChange={(v) => editLayout({ features: v })}
              label={(f, i) => f.title || `${i + 1}`}
              t={t}
              render={(f, upd) => (
                <div className="flex flex-col gap-2">
                  <SelectField
                    label={t("lp.field.icon")}
                    value={f.icon}
                    onChange={(v) => upd({ ...f, icon: v })}
                    options={FEATURE_ICONS.map((i) => ({ value: i, label: i }))}
                  />
                  <TextField label={t("lp.field.heading")} maxLength={60} value={f.title} onChange={(v) => upd({ ...f, title: v })} />
                  <TextField label={t("lp.field.subline")} maxLength={100} value={f.sub} onChange={(v) => upd({ ...f, sub: v })} />
                </div>
              )}
            />
            {layout.features.length < 6 ? (
              <AddButton onClick={() => editLayout({ features: [...layout.features, { icon: "shield", title: "", sub: "" }] })}>
                {t("hub.ed.add")}
              </AddButton>
            ) : null}
          </Group>

          <Group register={registerPanel} k="reviews" open={open} toggle={toggle} icon={MessageSquareQuote} title={t("hub.ed.p.reviews")} summary={String(layout.testimonials.length)}>
            <Rows
              items={layout.testimonials}
              onChange={(v) => editLayout({ testimonials: v })}
              label={(r, i) => r.name || `${i + 1}`}
              t={t}
              render={(r, upd) => (
                <div className="flex flex-col gap-2">
                  <TextField label={t("lp.reviews.name")} maxLength={80} value={r.name} onChange={(v) => upd({ ...r, name: v })} />
                  <SelectField
                    label="★"
                    value={String(r.rating)}
                    onChange={(v) => upd({ ...r, rating: Number(v) })}
                    options={[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: "★".repeat(n) }))}
                  />
                  <TextField label={t("lp.reviews.text")} multiline rows={3} maxLength={400} value={r.text} onChange={(v) => upd({ ...r, text: v })} />
                </div>
              )}
            />
            {layout.testimonials.length < 20 ? (
              <AddButton onClick={() => editLayout({ testimonials: [...layout.testimonials, { name: "", text: "", rating: 5 }] })}>
                {t("hub.ed.add")}
              </AddButton>
            ) : null}
            {!layout.sections.some((x) => x.type === "testimonials") && layout.testimonials.length ? (
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">{t("store.layout.testimonialsHint")}</p>
            ) : null}
          </Group>

          <Group register={registerPanel} k="socials" open={open} toggle={toggle} icon={Share2} title={t("hub.ed.p.socials")} summary={String(SOCIALS.filter((k) => layout.socials[k]).length)}>
            <div className="flex flex-col gap-2">
              {SOCIALS.map((k) => (
                <TextField
                  key={k}
                  label={k}
                  maxLength={200}
                  value={layout.socials[k] ?? ""}
                  onChange={(v) => editLayout({ socials: { ...layout.socials, [k]: v } })}
                  placeholder="https://"
                />
              ))}
            </div>
          </Group>
        </aside>

        {/* ── Preview ── */}
        <section
          className={cn(
            "relative min-h-0 bg-[var(--surface-muted)] lg:block",
            mobileView === "preview" ? "block" : "hidden",
          )}
        >
          {loadFailed ? (
            <div className="grid h-full place-items-center p-6 text-sm text-[var(--text-muted)]">{t("hub.ed.previewFailed")}</div>
          ) : (
            <PreviewStage device={device} frame={frame} loading={!doc} t={t} />
          )}
        </section>
      </div>
    </div>,
    host,
  );
}

const noopSubscribe = () => () => {};

/* ══ pieces ══════════════════════════════════════════════════════════════ */

function brandFrom(s: StoreSettings): Brand {
  const d = draftFrom(s);
  return { theme: d.theme, brandColor: d.brandColor, name: d.name, tagline: d.tagline, logoUrl: d.logoUrl };
}

function themeKey(id: string): string {
  return THEMES.some((x) => x.id === id) ? id : "classic";
}

/**
 * The preview canvas. Desktop: a 1440px-wide storefront scaled down to the
 * panel (what a shopper on a laptop sees, shrunk); phone: a 390px frame at
 * real size. The iframe is never re-created on a switch, so the storefront
 * keeps its scroll position and state.
 */
function PreviewStage({
  device,
  frame,
  loading,
  t,
}: {
  device: "desktop" | "mobile";
  frame: React.RefObject<HTMLIFrameElement | null>;
  loading: boolean;
  t: (k: MessageKey) => string;
}) {
  const box = React.useRef<HTMLDivElement | null>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // On a narrow screen (the editor on a phone) the preview is always the
  // phone view, shrunk to fit the width.
  const narrow = size.w > 0 && size.w < 700;
  const view = narrow ? "mobile" : device;
  const pad = narrow ? 12 : 24;
  const deskW = 1440;
  const phoneW = 390;
  const scale =
    view === "desktop"
      ? Math.min(1, Math.max(0.2, (size.w - pad * 2) / deskW))
      : Math.min(1, Math.max(0.5, (size.w - pad * 2) / phoneW));
  const frameW = view === "desktop" ? deskW : phoneW;
  const frameH =
    view === "desktop"
      ? Math.max(400, (size.h - pad * 2) / scale)
      : Math.min(844, Math.max(480, (size.h - pad * 2) / scale));

  return (
    <div ref={box} className="absolute inset-0 overflow-hidden" dir="ltr">
      <div
        className={cn(
          "absolute overflow-hidden bg-white shadow-[0_10px_40px_-12px_rgba(15,23,42,0.35)]",
          view === "desktop" ? "rounded-[10px]" : narrow ? "rounded-[14px]" : "rounded-[28px] ring-[10px] ring-neutral-900",
        )}
        style={{
          width: frameW * scale,
          height: frameH * scale,
          left: Math.max(pad, (size.w - frameW * scale) / 2),
          top: pad,
        }}
      >
        <iframe
          ref={frame}
          title={t("hub.ed.preview")}
          src={`${PREVIEW_ORIGIN}/s/preview`}
          style={{ width: frameW, height: frameH, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }}
        />
        {loading ? (
          <div className="absolute inset-0 grid place-items-center bg-white/70">
            <Spinner />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Group({
  k,
  open,
  toggle,
  icon: Icon,
  title,
  summary,
  register,
  children,
}: {
  k: PanelKey;
  open: PanelKey | null;
  toggle: (k: PanelKey) => void;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  summary?: string;
  register?: (k: PanelKey, el: HTMLDivElement | null) => void;
  children: React.ReactNode;
}) {
  const on = open === k;
  return (
    <div
      className="scroll-mt-2 border-b border-[var(--border)]"
      ref={(el) => register?.(k, el)}
    >
      <button
        type="button"
        aria-expanded={on}
        onClick={() => toggle(k)}
        className={cn(
          "flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-[var(--surface-muted)]",
          on && "bg-[var(--surface-muted)]",
        )}
      >
        <span
          className={cn(
            "grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-md)]",
            on ? "bg-[var(--brand)] text-white" : "bg-[var(--surface-muted)] text-[var(--text-body)]",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[var(--text-strong)]">{title}</span>
          {summary ? <span className="block truncate text-[11px] text-[var(--text-muted)]">{summary}</span> : null}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[var(--text-muted)] transition", on && "rotate-180")} />
      </button>
      {on ? <div className="px-4 pb-5 pt-2">{children}</div> : null}
    </div>
  );
}

function ThemeCard({
  th,
  on,
  current,
  onPick,
  t,
}: {
  th: ThemePreset;
  on: boolean;
  current: boolean;
  onPick: () => void;
  t: (k: MessageKey) => string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border text-start transition",
        on ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/30" : "border-[var(--border)] hover:border-[var(--text-muted)]",
      )}
    >
      <ThemeThumb theme={th} />
      <span className="flex items-center justify-between gap-1 border-t border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
        <span className="truncate text-xs font-semibold text-[var(--text-strong)]">{t(`hub.theme.${th.id}` as MessageKey)}</span>
        {current ? (
          <span className="shrink-0 rounded-full bg-[var(--surface-muted)] px-1.5 text-[9px] font-medium leading-4 text-[var(--text-body)]">
            {t("hub.theme.current")}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function Swatch({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ok = /^#[0-9a-fA-F]{6}$/.test(value);
  return (
    <label className="flex cursor-pointer flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] p-2 text-[11px] font-medium text-[var(--text-body)] hover:border-[var(--text-muted)]">
      <span className="truncate">{label}</span>
      <span className="flex items-center gap-1.5">
        <span className="h-6 w-6 shrink-0 rounded-full border border-black/10" style={{ background: ok ? value : "#000" }} />
        <code className="truncate text-[10px] text-[var(--text-muted)]">{value}</code>
      </span>
      <input type="color" value={ok ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="sr-only" />
    </label>
  );
}

/** A reorderable list where one row at a time is open for editing. */
function Rows<T>({
  items,
  onChange,
  label,
  warn,
  render,
  onOpen,
  openRow: openRowProp,
  setOpenRow: setOpenRowProp,
  t,
}: {
  items: T[];
  onChange: (next: T[]) => void;
  label: (item: T, i: number) => string;
  /** 089 — what this row still needs before it can be saved, if anything. */
  warn?: (item: T) => string | null;
  render: (item: T, update: (next: T) => void) => React.ReactNode;
  onOpen?: (i: number) => void;
  /** Controlled open row (the sections list: a click in the preview opens one). */
  openRow?: number | null;
  setOpenRow?: (i: number | null) => void;
  t: (k: MessageKey) => string;
}) {
  const [openRowState, setOpenRowState] = React.useState<number | null>(null);
  const openRow = setOpenRowProp ? (openRowProp ?? null) : openRowState;
  const setOpenRow = setOpenRowProp ?? setOpenRowState;
  const rowRefs = React.useRef<(HTMLLIElement | null)[]>([]);
  React.useEffect(() => {
    if (openRow !== null) rowRefs.current[openRow]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [openRow]);
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
    if (openRow === i) setOpenRow(j);
  };
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, i) => {
        const on = openRow === i;
        const need = warn?.(item) ?? null;
        return (
          <li
            key={i}
            ref={(el) => {
              rowRefs.current[i] = el;
            }}
            className={cn("rounded-[var(--radius-md)] border", on ? "border-[var(--brand)]" : "border-[var(--border)]")}
          >
            <div className="flex items-center gap-1 ps-3 pe-1">
              <button
                type="button"
                className="min-w-0 flex-1 truncate py-2.5 text-start text-sm font-medium text-[var(--text-strong)]"
                onClick={() => {
                  setOpenRow(on ? null : i);
                  if (!on) onOpen?.(i);
                }}
              >
                {label(item, i)}
                {need ? (
                  <span className="mt-0.5 flex items-center gap-1 text-[11px] font-normal text-amber-600 dark:text-amber-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-current" /> {need}
                  </span>
                ) : null}
              </button>
              <IconBtn label="↑" onClick={() => move(i, -1)} disabled={i === 0}>
                <ChevronUp className="h-4 w-4" />
              </IconBtn>
              <IconBtn label="↓" onClick={() => move(i, 1)} disabled={i === items.length - 1}>
                <ChevronDown className="h-4 w-4" />
              </IconBtn>
              <IconBtn
                label={t("act.remove")}
                danger
                onClick={() => {
                  onChange(items.filter((_, j) => j !== i));
                  setOpenRow(null);
                }}
              >
                <Trash2 className="h-4 w-4" />
              </IconBtn>
            </div>
            {on ? (
              <div className="border-t border-[var(--border)] p-3">
                {render(item, (next) => onChange(items.map((x, j) => (j === i ? next : x))))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-sm)] transition disabled:opacity-30",
        danger ? "text-danger hover:bg-danger/10" : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]",
      )}
    >
      {children}
    </button>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-dashed border-[var(--border)] py-2.5 text-sm font-medium text-[var(--text-body)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
    >
      <Plus className="h-4 w-4" /> {children}
    </button>
  );
}

function AddSection({
  t,
  onAdd,
  recommended,
  themeName,
}: {
  t: (k: MessageKey) => string;
  onAdd: (type: StoreSectionType) => void;
  recommended: StoreSectionType[];
  themeName: string;
}) {
  const [openMenu, setOpenMenu] = React.useState(false);
  const others = SECTION_TYPES.filter((x) => !recommended.includes(x));
  const item = (type: StoreSectionType, star: boolean) => (
    <li key={type}>
      <button
        type="button"
        className="flex w-full items-start gap-1.5 rounded-[var(--radius-sm)] px-2 py-2 text-start hover:bg-[var(--surface-muted)]"
        onClick={() => {
          onAdd(type);
          setOpenMenu(false);
        }}
      >
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-[var(--text-strong)]">
            {star ? "★ " : ""}
            {t(SECTION_LABEL[type])}
          </span>
          <span className="block text-[10px] leading-4 text-[var(--text-muted)]">
            {t(`hub.ed.desc.${type}` as MessageKey)}
          </span>
        </span>
      </button>
    </li>
  );
  return (
    <div className="relative">
      <AddButton onClick={() => setOpenMenu((v) => !v)}>{t("hub.ed.addSection")}</AddButton>
      {openMenu ? (
        <div className="mt-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
          <p className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--brand)]">
            {t("hub.ed.forTheme")} {themeName}
          </p>
          <ul className="grid grid-cols-2 gap-1">{recommended.map((x) => item(x, true))}</ul>
          <p className="mt-1 border-t border-[var(--border)] px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {t("hub.ed.allBlocks")}
          </p>
          <ul className="grid grid-cols-2 gap-1">{others.map((x) => item(x, false))}</ul>
        </div>
      ) : null}
    </div>
  );
}

function SlideForm({
  t,
  slide,
  onChange,
  slug,
}: {
  t: (k: MessageKey) => string;
  slide: StoreSlide;
  onChange: (s: StoreSlide) => void;
  slug: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <MediaInput label={t("store.layout.image")} folder="landing" value={slide.image} onChange={(url) => onChange({ ...slide, image: url })} />
      <TextField label={t("store.layout.slideTitle")} maxLength={120} value={slide.title ?? ""} onChange={(v) => onChange({ ...slide, title: v })} />
      <TextField label={t("store.layout.slideSub")} maxLength={200} value={slide.subtitle ?? ""} onChange={(v) => onChange({ ...slide, subtitle: v })} />
      <div className="grid grid-cols-2 gap-2">
        <TextField label={t("store.layout.cta")} maxLength={40} value={slide.cta ?? ""} onChange={(v) => onChange({ ...slide, cta: v })} />
        <TextField label={t("store.layout.eyebrow")} maxLength={60} value={slide.eyebrow ?? ""} onChange={(v) => onChange({ ...slide, eyebrow: v })} />
      </div>
      <TextField
        label={t("store.layout.href")}
        maxLength={300}
        value={slide.href ?? ""}
        onChange={(v) => onChange({ ...slide, href: v })}
        placeholder={`/s/${slug || "…"}/c/all`}
      />
    </div>
  );
}

function SectionForm({
  t,
  section: x,
  onChange,
  categories,
  slug,
}: {
  t: (k: MessageKey) => string;
  section: StoreSection;
  onChange: (s: StoreSection) => void;
  categories: StoreSettings["categories"];
  slug: string;
}) {
  const set = (patch: Partial<StoreSection>) => onChange({ ...x, ...patch });
  const banners = x.banners ?? [];
  const range = SECTION_IMAGES[x.type];
  const linkPh = `/s/${slug || "…"}/c/all`;
  const title = (hint?: boolean) => (
    <TextField
      label={t("store.layout.sectionTitle")}
      maxLength={80}
      value={x.title ?? ""}
      onChange={(v) => set({ title: v })}
      hint={hint ? t("store.layout.sectionTitleHint") : undefined}
    />
  );
  const setBanner = (i: number, nb: StoreSlide) => set({ banners: banners.map((y, j) => (j === i ? nb : y)) });

  switch (x.type) {
    case "best_sellers":
    case "new_arrivals":
    case "category_row":
    case "product_tabs":
      return (
        <div className="flex flex-col gap-2">
          {x.type === "category_row" ? (
            <SelectField
              label={t("col.category")}
              value={x.categoryId ? String(x.categoryId) : ""}
              onChange={(v) => set({ categoryId: Number(v) })}
              options={categories.map((c) => ({ value: String(c.id), label: `${c.name} (${c.count})` }))}
            />
          ) : null}
          {title(true)}
          <TextField label={t("hub.ed.subtitle")} maxLength={200} value={x.subtitle ?? ""} onChange={(v) => set({ subtitle: v })} />
          <SelectField
            label={t("store.layout.limit")}
            value={String(x.limit ?? 8)}
            onChange={(v) => set({ limit: Number(v) })}
            options={[4, 6, 8, 10, 12].map((n) => ({ value: String(n), label: String(n) }))}
          />
        </div>
      );
    case "categories":
    case "testimonials":
      return <div className="flex flex-col gap-2">{title(true)}</div>;
    case "features":
      return <p className="text-xs text-[var(--text-muted)]">{t("hub.ed.noOptions")}</p>;
    case "rich_text":
      return (
        <div className="flex flex-col gap-2">
          {title()}
          <TextField label={t("hub.ed.subtitle")} maxLength={200} value={x.subtitle ?? ""} onChange={(v) => set({ subtitle: v })} />
          <TextField
            label={t("hub.ed.text")}
            multiline
            rows={6}
            maxLength={2000}
            value={x.text ?? ""}
            onChange={(v) => set({ text: v })}
            hint={t("hub.ed.textHint")}
          />
        </div>
      );
    case "story": {
      const b = banners[0] ?? blankSlide();
      return (
        <div className="flex flex-col gap-2">
          <MediaInput label={t("store.layout.image")} folder="landing" value={b.image} onChange={(url) => set({ banners: [{ ...b, image: url }] })} />
          <TextField label={t("store.layout.eyebrow")} maxLength={60} value={b.eyebrow ?? ""} onChange={(v) => set({ banners: [{ ...b, eyebrow: v }] })} />
          {title()}
          <TextField
            label={t("hub.ed.text")}
            multiline
            rows={5}
            maxLength={2000}
            value={x.text ?? ""}
            onChange={(v) => set({ text: v })}
            hint={t("hub.ed.textHint")}
          />
          <div className="grid grid-cols-2 gap-2">
            <TextField label={t("store.layout.cta")} maxLength={40} value={b.cta ?? ""} onChange={(v) => set({ banners: [{ ...b, cta: v }] })} />
            <TextField label={t("store.layout.href")} maxLength={300} value={b.href ?? ""} onChange={(v) => set({ banners: [{ ...b, href: v }] })} placeholder={linkPh} />
          </div>
        </div>
      );
    }
    case "faq": {
      const items = x.faq ?? [];
      return (
        <div className="flex flex-col gap-2">
          {title()}
          {items.map((f, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-2">
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <TextField
                    label={`${t("hub.ed.question")} ${i + 1}`}
                    maxLength={200}
                    value={f.q}
                    onChange={(v) => set({ faq: items.map((y, j) => (j === i ? { ...y, q: v } : y)) })}
                  />
                </div>
                <IconBtn label={t("act.remove")} danger onClick={() => set({ faq: items.filter((_, j) => j !== i) })}>
                  <Trash2 className="h-4 w-4" />
                </IconBtn>
              </div>
              <TextField
                label={t("hub.ed.answer")}
                multiline
                rows={3}
                maxLength={1000}
                value={f.a}
                onChange={(v) => set({ faq: items.map((y, j) => (j === i ? { ...y, a: v } : y)) })}
              />
            </div>
          ))}
          {items.length < 20 ? <AddButton onClick={() => set({ faq: [...items, { q: "", a: "" }] })}>{t("hub.ed.addQuestion")}</AddButton> : null}
        </div>
      );
    }
    case "countdown":
      return (
        <div className="flex flex-col gap-2">
          {title()}
          <TextField label={t("hub.ed.subtitle")} maxLength={200} value={x.subtitle ?? ""} onChange={(v) => set({ subtitle: v })} />
          <label className="flex flex-col gap-1 text-sm font-medium text-[var(--text-strong)]">
            {t("hub.ed.endsAt")}
            <input
              type="datetime-local"
              value={x.endsAt ? toLocalInput(x.endsAt) : ""}
              onChange={(e) => set({ endsAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
              className="h-11 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <TextField label={t("store.layout.cta")} maxLength={40} value={x.cta ?? ""} onChange={(v) => set({ cta: v })} />
            <TextField label={t("store.layout.href")} maxLength={300} value={x.href ?? ""} onChange={(v) => set({ href: v })} placeholder={linkPh} />
          </div>
        </div>
      );
    default: {
      // Image blocks: banner, double/triple banner, slideshow, brands, tiles.
      const fixed = range && range[0] === range[1];
      const kind = x.type === "brands" ? "logo" : x.type === "image_tiles" ? "tile" : "slide";
      return (
        <div className="flex flex-col gap-2">
          {x.type === "brands" || x.type === "image_tiles" ? title() : null}
          {banners.map((b, i) => (
            <div key={i} className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-2">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-body)]">
                  {t(kind === "logo" ? "hub.ed.logo" : kind === "tile" ? "hub.ed.tile" : "hub.ed.banner")} {i + 1}
                </span>
                {!fixed && banners.length > (range?.[0] ?? 0) ? (
                  <IconBtn label={t("act.remove")} danger onClick={() => set({ banners: banners.filter((_, j) => j !== i) })}>
                    <Trash2 className="h-4 w-4" />
                  </IconBtn>
                ) : null}
              </div>
              {kind === "slide" ? (
                <SlideForm t={t} slide={b} slug={slug} onChange={(nb) => setBanner(i, nb)} />
              ) : (
                <div className="flex flex-col gap-2">
                  <MediaInput label={t("store.layout.image")} folder="landing" value={b.image} onChange={(url) => setBanner(i, { ...b, image: url })} />
                  {kind === "tile" ? (
                    <TextField label={t("hub.ed.label")} maxLength={120} value={b.title ?? ""} onChange={(v) => setBanner(i, { ...b, title: v })} />
                  ) : null}
                  <TextField label={t("store.layout.href")} maxLength={300} value={b.href ?? ""} onChange={(v) => setBanner(i, { ...b, href: v })} placeholder={linkPh} />
                </div>
              )}
            </div>
          ))}
          {!fixed && range && banners.length < range[1] ? (
            <AddButton onClick={() => set({ banners: [...banners, blankSlide()] })}>
              {t(kind === "logo" ? "hub.ed.addLogo" : kind === "tile" ? "hub.ed.addTile" : "hub.ed.addBanner")}
            </AddButton>
          ) : null}
        </div>
      );
    }
  }
}

/** ISO → the `YYYY-MM-DDTHH:mm` a datetime-local input shows, in local time. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
