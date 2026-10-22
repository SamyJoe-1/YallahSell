"use client";

import * as React from "react";
import {
  ExternalLink,
  Image as ImageIcon,
  LayoutList,
  LayoutTemplate,
  MessageSquareQuote,
  Paintbrush,
  RotateCcw,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { saveStore, type StoreLayout, type StoreSettings } from "@/lib/api/landing";
import { StoreLayoutEditor, layoutErrors, layoutPayload, type StoreLayoutPart } from "@/components/landing/StoreLayoutEditor";
import { HubTabs, SaveBar } from "./hub-ui";
import { draftFrom, saveInput } from "./store-draft";
import { ThemePicker } from "./ThemePicker";

/** 087 — "theme" is the hub's own group (it is not part of the layout JSON). */
type DesignPart = StoreLayoutPart | "theme";
const PARTS = ["theme", "look", "hero", "sections", "features", "testimonials", "socials"] as const;

/**
 * The store's home page, one group at a time: Theme · Look · Hero · Sections ·
 * Trust · Reviews · Social. Every group edits the same layout object (plus,
 * for Theme, the store's theme key and brand colour); one Save sends it.
 * Nothing here is more than a screen tall.
 */
export function DesignTab({
  s,
  merchantId,
  initial,
  onSaved,
}: {
  s: StoreSettings;
  merchantId?: string;
  initial?: string;
  onSaved: (s: StoreSettings) => void;
}) {
  const { t } = useI18n();
  const [part, setPart] = React.useState<DesignPart>(
    (PARTS as readonly string[]).includes(initial ?? "") ? (initial as DesignPart) : "theme",
  );
  const [layout, setLayout] = React.useState<StoreLayout>(s.layout);
  const [theme, setTheme] = React.useState<string>(s.theme);
  const [brand, setBrand] = React.useState<string>(s.brandColor);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const save = async (reset = false) => {
    setBusy(true);
    try {
      const next = await saveStore(
        saveInput(
          { ...draftFrom(s), theme, brandColor: brand },
          s,
          merchantId,
          reset ? { resetLayout: true } : { layout: layoutPayload(layout) },
        ),
      );
      notify.success(t("store.saved"));
      setLayout(next.layout);
      setTheme(next.theme);
      setBrand(next.brandColor);
      setDirty(false);
      onSaved(next);
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HubTabs<DesignPart>
          size="sm"
          value={part}
          onChange={setPart}
          tabs={[
            { key: "theme", label: t("hub.design.theme"), icon: LayoutTemplate },
            { key: "look", label: t("hub.design.look"), icon: Paintbrush },
            { key: "hero", label: t("hub.design.hero"), icon: ImageIcon },
            { key: "sections", label: t("hub.design.sections"), icon: LayoutList },
            { key: "features", label: t("hub.design.trust"), icon: ShieldCheck },
            { key: "testimonials", label: t("hub.design.reviews"), icon: MessageSquareQuote },
            { key: "socials", label: t("hub.design.social"), icon: Share2 },
          ]}
        />
        {s.publicUrl ? (
          <a href={s.publicUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand)] hover:underline">
            <ExternalLink className="h-3.5 w-3.5" /> {t("hub.preview")}
          </a>
        ) : null}
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        {part === "theme" ? (
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-strong)]">{t("hub.theme.title")}</h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t("hub.theme.hint")}</p>
            </div>
            <ThemePicker
              value={theme}
              saved={s.theme}
              t={t}
              onPick={(th) => {
                if (th.id === theme) return;
                // A theme comes with its colours; the seller can still
                // re-tune them under Look before saving.
                setTheme(th.id);
                setBrand(th.brand);
                setLayout((l) => ({ ...l, buttonColor: th.button, accentColor: th.accent }));
                setDirty(true);
              }}
            />
            <p className="text-xs text-[var(--text-muted)]">{t("hub.theme.colors")}</p>
          </div>
        ) : (
          <StoreLayoutEditor
            t={t}
            part={part}
            value={layout}
            onChange={(l) => {
              setLayout(l);
              setDirty(true);
            }}
            categories={s.categories}
            storeSlug={s.slug ?? ""}
          />
        )}
      </div>

      <SaveBar dirty={dirty}>
        {!layout.generated ? (
          <Button variant="ghost" size="sm" onClick={() => void save(true)} disabled={busy}>
            <RotateCcw className="h-4 w-4" /> {t("store.layout.reset")}
          </Button>
        ) : null}
        <Button size="sm" loading={busy} disabled={!dirty || layoutErrors(layout)} onClick={() => void save()}>
          {t("store.save")}
        </Button>
      </SaveBar>
    </div>
  );
}
