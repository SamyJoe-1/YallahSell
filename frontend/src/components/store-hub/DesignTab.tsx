"use client";

import * as React from "react";
import { ExternalLink, Image as ImageIcon, LayoutList, MessageSquareQuote, Paintbrush, RotateCcw, Share2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { saveStore, type StoreLayout, type StoreSettings } from "@/lib/api/landing";
import { StoreLayoutEditor, layoutErrors, layoutPayload, type StoreLayoutPart } from "@/components/landing/StoreLayoutEditor";
import { HubTabs, SaveBar } from "./hub-ui";
import { draftFrom, saveInput } from "./store-draft";

/**
 * The store's home page, one group at a time: Look · Hero · Sections · Trust ·
 * Reviews · Social. Every group edits the same layout object; one Save sends
 * it. Nothing here is more than a screen tall.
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
  const [part, setPart] = React.useState<StoreLayoutPart>(
    (["look", "hero", "sections", "features", "testimonials", "socials"] as const).includes(initial as StoreLayoutPart)
      ? (initial as StoreLayoutPart)
      : "look",
  );
  const [layout, setLayout] = React.useState<StoreLayout>(s.layout);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const save = async (reset = false) => {
    setBusy(true);
    try {
      const next = await saveStore(
        saveInput(draftFrom(s), s, merchantId, reset ? { resetLayout: true } : { layout: layoutPayload(layout) }),
      );
      notify.success(t("store.saved"));
      setLayout(next.layout);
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
        <HubTabs<StoreLayoutPart>
          size="sm"
          value={part}
          onChange={setPart}
          tabs={[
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
