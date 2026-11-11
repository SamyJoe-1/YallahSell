"use client";

import * as React from "react";
import { Ban, Phone, Power, Radar, ShieldCheck, Store as StoreIcon, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { PixelEditor, pixelError } from "@/components/landing/PixelEditor";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { deleteStore, saveStore, setStoreActive, type StoreSettings } from "@/lib/api/landing";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormGrid, HubTabs, Panel, SaveBar } from "./hub-ui";
import { BrandPreview } from "./StoreOnboarding";
import { BlockedPhonesPanel } from "./BlockedPhonesPanel";
import { AbuseBlocksPanel } from "./AbuseBlocksPanel";
import { ProtectionPanel } from "./ProtectionPanel";
import { draftFrom, saveInput, SLUG_OK, whatsappOk, type StoreDraft } from "./store-draft";

type Sub = "brand" | "contact" | "tracking" | "protection" | "blocked" | "status" | "danger";

/** Store identity in four short groups; one Save for all of them. */
export function SettingsTab({
  s,
  merchantId,
  initial,
  isStaff,
  mayReview,
  onSaved,
  onDeleted,
}: {
  s: StoreSettings;
  merchantId?: string;
  initial?: string;
  isStaff: boolean;
  mayReview: boolean;
  onSaved: (s: StoreSettings) => void;
  onDeleted: () => void;
}) {
  const { t } = useI18n();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [sub, setSub] = React.useState<Sub>(
    (["brand", "contact", "tracking", "protection", "blocked", "status", "danger"] as const).includes(initial as Sub) ? (initial as Sub) : "brand",
  );
  const [d, setD] = React.useState<StoreDraft>(() => draftFrom(s));
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const set = <K extends keyof StoreDraft>(k: K, v: StoreDraft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setDirty(true);
  };
  const valid =
    d.name.trim().length >= 2 && SLUG_OK(d.slug) && whatsappOk(d.whatsapp) && d.pixels.every((p) => !pixelError(p));

  const save = async () => {
    setBusy(true);
    try {
      const next = await saveStore(saveInput(d, s, merchantId));
      notify.success(t("store.saved"));
      setDirty(false);
      onSaved(next);
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  const tabs = [
    { key: "brand" as const, label: t("hub.set.brand"), icon: StoreIcon },
    { key: "contact" as const, label: t("hub.set.contact"), icon: Phone },
    { key: "tracking" as const, label: t("hub.set.tracking"), icon: Radar, badge: d.pixels.length || undefined },
    { key: "protection" as const, label: t("hub.prot.tab"), icon: ShieldCheck },
    { key: "blocked" as const, label: t("hub.block.tab"), icon: Ban },
    ...(isStaff && mayReview ? [{ key: "status" as const, label: t("hub.set.status"), icon: Power }] : []),
    { key: "danger" as const, label: t("hub.set.danger"), icon: Trash2 },
  ];

  return (
    <div className="flex flex-col gap-4">
      <HubTabs<Sub> size="sm" value={sub} onChange={setSub} tabs={tabs} />

      {sub === "brand" ? (
        <Panel>
          <div className="grid gap-5 lg:grid-cols-[1fr_16rem]">
            <FormGrid>
              <TextField label={t("store.name")} name="name" required maxLength={120} value={d.name} onChange={(v) => set("name", v)} />
              <TextField
                label={t("store.slug")}
                name="slug"
                required
                maxLength={60}
                value={d.slug}
                onChange={(v) => set("slug", v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-"))}
                error={d.slug && !SLUG_OK(d.slug) ? t("store.slugInvalid") : undefined}
                hint={`/s/${d.slug || "…"}`}
              />
              <TextField label={t("store.tagline")} maxLength={200} value={d.tagline} onChange={(v) => set("tagline", v)} />
              <div className="grid grid-cols-[1fr_auto] gap-3">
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
                  <input
                    type="color"
                    value={d.brandColor}
                    onChange={(e) => set("brandColor", e.target.value)}
                    className="h-11 w-14 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent p-0.5"
                  />
                </label>
              </div>
              <div className="sm:col-span-2">
                <TextField label={t("store.about")} multiline rows={2} maxLength={2000} value={d.about} onChange={(v) => set("about", v)} />
              </div>
            </FormGrid>
            <div className="flex flex-col gap-3">
              <BrandPreview d={d} />
              <MediaInput label={t("store.logo")} folder="landing" value={d.logoUrl} onChange={(v) => set("logoUrl", v)} />
            </div>
          </div>
        </Panel>
      ) : sub === "contact" ? (
        <Panel title={t("hub.set.contact")} hint={t("hub.set.contactHint")}>
          <div className="max-w-md">
            <TextField
              label={t("lp.wa.label")}
              mode="tel"
              maxLength={24}
              value={d.whatsapp}
              onChange={(v) => set("whatsapp", v)}
              error={!whatsappOk(d.whatsapp) ? t("lp.wa.invalid") : undefined}
              hint={t("lp.wa.hint")}
            />
          </div>
        </Panel>
      ) : sub === "protection" ? (
        <ProtectionPanel s={s} merchantId={merchantId} onSaved={onSaved} />
      ) : sub === "blocked" ? (
        <div className="flex flex-col gap-4">
          <BlockedPhonesPanel merchantId={merchantId} />
          <AbuseBlocksPanel merchantId={merchantId} />
        </div>
      ) : sub === "tracking" ? (
        <Panel title={t("hub.pixels.title")} hint={t("hub.pixels.hint")}>
          <PixelEditor value={d.pixels} onChange={(v) => set("pixels", v)} />
        </Panel>
      ) : sub === "danger" ? (
        <Panel title={t("hub.set.danger")} hint={t("hub.del.hint")}>
          <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
            {t("hub.set.danger")}
          </Button>
          <ConfirmDialog
            open={confirmDelete}
            onClose={() => setConfirmDelete(false)}
            title={t("hub.del.confirmTitle")}
            body={t("hub.del.confirmBody")}
            confirmLabel={t("hub.set.danger")}
            t={t}
            onConfirm={async () => {
              try {
                await deleteStore(merchantId);
                notify.success(t("hub.del.done"));
                onDeleted();
              } catch (e) {
                notify.error(friendlyMessage(e).message);
              }
            }}
          />
        </Panel>
      ) : (
        <Panel title={t("hub.set.status")} hint={t("hub.set.statusHint")}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">{s.active ? t("hub.status.on") : t("hub.status.review")}</span>
            <Button
              size="sm"
              variant={s.active ? "danger" : "primary"}
              onClick={async () => {
                if (!merchantId) return;
                try {
                  await setStoreActive(merchantId, !s.active);
                  onSaved({ ...s, active: !s.active, publicUrl: s.active ? null : s.publicUrl });
                } catch (e) {
                  notify.error(friendlyMessage(e).message);
                }
              }}
            >
              {s.active ? t("act.disable") : t("act.approve")}
            </Button>
          </div>
        </Panel>
      )}

      {sub !== "status" && sub !== "blocked" && sub !== "protection" && sub !== "danger" ? (
        <SaveBar dirty={dirty}>
          <Button size="sm" loading={busy} disabled={!dirty || !valid} onClick={() => void save()}>
            {t("store.save")}
          </Button>
        </SaveBar>
      ) : null}
    </div>
  );
}
