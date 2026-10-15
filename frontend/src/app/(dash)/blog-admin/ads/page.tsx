"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { MEDIA_IMAGE_ACCEPT, toAbsolute, uploadMedia } from "@/lib/api/media";
import {
  deleteBlogCreative,
  fetchBlogSlots,
  saveBlogCreative,
  saveBlogSlot,
  toUploadPath,
  type BlogAdProvider,
  type BlogCreative,
  type BlogSlot,
} from "@/lib/api/blog";
import { BlogGate, useBlogStrings } from "../_components/Gate";
import { SLOT_INFO } from "../_components/strings";

/**
 * Blog → Ads. One card per PLACEMENT (the code owns where ads can be and
 * their reserved sizes; this page owns what fills them):
 *   Off      → the slot renders nothing (no empty gap on the page)
 *   AdSense  → an ad-unit id; the publisher id is BLOG_ADSENSE_CLIENT env
 *   Direct   → uploaded creatives, weighted rotation, optional date window,
 *              viewable impressions + clicks counted first-party.
 */
export default function BlogAdsPage() {
  return (
    <BlogGate permission="blog.ads.manage">
      <Ads />
    </BlogGate>
  );
}

type CreativeDraft = Omit<BlogCreative, "id"> & { id: number | null };

const toLocal = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : "");

function Ads() {
  const s = useBlogStrings();
  const [slots, setSlots] = React.useState<BlogSlot[] | null>(null);
  const [savingSlot, setSavingSlot] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<CreativeDraft | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [uploading, setUploading] = React.useState<"imageUrl" | "mobileImageUrl" | null>(null);

  React.useEffect(() => {
    fetchBlogSlots().then(setSlots).catch((e) => notify.error(friendlyMessage(e).message));
  }, []);

  const updateSlot = async (slot: BlogSlot, provider: BlogAdProvider, adsenseSlotId: string | null) => {
    setSavingSlot(slot.key);
    try {
      setSlots(await saveBlogSlot({ slotKey: slot.key, provider, adsenseSlotId }));
      notify.success(s.saved);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setSavingSlot(null);
    }
  };

  const upload = async (field: "imageUrl" | "mobileImageUrl", file: File) => {
    if (!draft) return;
    setUploading(field);
    try {
      const url = toUploadPath(await uploadMedia(file, "blog"));
      setDraft((d) => (d ? { ...d, [field]: url } : d));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setUploading(null);
    }
  };

  const saveCreative = async () => {
    if (!draft) return;
    if (!draft.imageUrl || !/^https:\/\//.test(draft.linkUrl) || draft.alt.trim().length < 2 || draft.name.trim().length < 2) {
      notify.error(`${s.image}, ${s.link}, ${s.alt}, ${s.name}`);
      return;
    }
    setBusy(true);
    try {
      setSlots(
        await saveBlogCreative({
          ...draft,
          startsAt: draft.startsAt ? new Date(draft.startsAt).toISOString() : null,
          endsAt: draft.endsAt ? new Date(draft.endsAt).toISOString() : null,
        }),
      );
      setDraft(null);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">{s.ads}</h1>
        <p className="text-sm text-[var(--text-muted)]">
          AdSense publisher id is set by the <code>BLOG_ADSENSE_CLIENT</code> server variable.
        </p>
      </header>
      {!slots && <div className="h-64 animate-pulse rounded-xl bg-[var(--surface)]" />}
      <div className="grid gap-4 lg:grid-cols-2">
        {slots?.map((slot) => (
          <SlotCard
            key={slot.key}
            slot={slot}
            saving={savingSlot === slot.key}
            onSave={updateSlot}
            onAdd={() =>
              setDraft({
                id: null,
                slotKey: slot.key,
                name: "",
                imageUrl: "",
                mobileImageUrl: null,
                linkUrl: "https://",
                alt: "",
                weight: 1,
                startsAt: null,
                endsAt: null,
                active: true,
              })
            }
            onEdit={(c) => setDraft({ ...c, startsAt: toLocal(c.startsAt), endsAt: toLocal(c.endsAt) })}
            onDelete={async (c) => {
              try {
                setSlots(await deleteBlogCreative(c.id));
              } catch (e) {
                notify.error(friendlyMessage(e).message);
              }
            }}
          />
        ))}
      </div>

      <Modal
        open={!!draft}
        onClose={() => !busy && setDraft(null)}
        busy={busy}
        size="lg"
        title={`${s.creatives} · ${draft ? SLOT_INFO[draft.slotKey]?.label ?? draft.slotKey : ""}`}
        description={draft ? `${s.size}: ${SLOT_INFO[draft.slotKey]?.sizes ?? ""}` : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={busy}>✕</Button>
            <Button onClick={() => void saveCreative()} loading={busy}>{s.save}</Button>
          </div>
        }
      >
        {draft && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={s.name} value={draft.name} maxLength={120} required onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <Input label={s.weight} type="number" min={1} max={100} value={draft.weight} onChange={(e) => setDraft({ ...draft, weight: Math.min(100, Math.max(1, Number(e.target.value) || 1)) })} />
            {(["imageUrl", "mobileImageUrl"] as const).map((field) => (
              <div key={field} className="space-y-2">
                <span className="text-sm font-medium">{field === "imageUrl" ? s.image : s.mobileImage}</span>
                {draft[field] && (
                  // eslint-disable-next-line @next/next/no-img-element -- admin preview
                  <img src={toAbsolute(draft[field] as string)} alt="" className="max-h-28 rounded-md border border-[var(--border)] object-contain" />
                )}
                <label className="block cursor-pointer rounded-lg border border-dashed border-[var(--border)] p-2.5 text-center text-sm text-[var(--text-muted)] hover:border-primary-500">
                  {uploading === field ? "…" : "Upload"}
                  <input
                    type="file"
                    hidden
                    accept={MEDIA_IMAGE_ACCEPT}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void upload(field, f);
                    }}
                  />
                </label>
              </div>
            ))}
            <Input label={s.link} value={draft.linkUrl} maxLength={500} required onChange={(e) => setDraft({ ...draft, linkUrl: e.target.value })} className="sm:col-span-2" />
            <Input label={s.alt} value={draft.alt} maxLength={200} required onChange={(e) => setDraft({ ...draft, alt: e.target.value })} />
            <div className="flex items-end justify-between gap-3 pb-2">
              <span className="text-sm">{s.active}</span>
              <Switch checked={draft.active} onCheckedChange={(v) => setDraft({ ...draft, active: v })} aria-label={s.active} />
            </div>
            <Input label={s.starts} type="datetime-local" value={draft.startsAt ?? ""} onChange={(e) => setDraft({ ...draft, startsAt: e.target.value || null })} />
            <Input label={s.ends} type="datetime-local" value={draft.endsAt ?? ""} onChange={(e) => setDraft({ ...draft, endsAt: e.target.value || null })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function SlotCard({
  slot,
  saving,
  onSave,
  onAdd,
  onEdit,
  onDelete,
}: {
  slot: BlogSlot;
  saving: boolean;
  onSave: (slot: BlogSlot, p: BlogAdProvider, id: string | null) => Promise<void>;
  onAdd: () => void;
  onEdit: (c: BlogCreative) => void;
  onDelete: (c: BlogCreative) => Promise<void>;
}) {
  const s = useBlogStrings();
  const [provider, setProvider] = React.useState<BlogAdProvider>(slot.provider);
  const [unit, setUnit] = React.useState(slot.adsenseSlotId ?? "");
  const info = SLOT_INFO[slot.key];
  const changed = provider !== slot.provider || (provider === "adsense" && unit !== (slot.adsenseSlotId ?? ""));
  // Snapshot once per mount: the live dot is a hint, not a clock.
  const [now] = React.useState(() => Date.now());

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{info?.label ?? slot.key}</h2>
          <p className="text-xs text-[var(--text-muted)]">
            <code>{slot.key}</code> · {info?.sizes}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            slot.provider === "off" ? "bg-neutral-200 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300" : "bg-success/15 text-success"
          }`}
        >
          {slot.provider === "off" ? s.off : slot.provider === "adsense" ? s.adsense : s.direct}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div role="radiogroup" aria-label={s.provider} className="flex rounded-lg border border-[var(--border)] p-0.5">
          {(["off", "adsense", "direct"] as const).map((p) => (
            <button
              key={p}
              role="radio"
              aria-checked={provider === p}
              onClick={() => setProvider(p)}
              className={`rounded-md px-3 py-1 text-sm ${provider === p ? "bg-primary-600 text-white" : "text-[var(--text-muted)]"}`}
            >
              {p === "off" ? s.off : p === "adsense" ? s.adsense : s.direct}
            </button>
          ))}
        </div>
        {provider === "adsense" && (
          <input
            value={unit}
            onChange={(e) => setUnit(e.target.value.replace(/\D/g, "").slice(0, 20))}
            placeholder={s.adsenseSlot}
            inputMode="numeric"
            className="h-9 w-44 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          />
        )}
        {changed && (
          <Button size="sm" loading={saving} onClick={() => void onSave(slot, provider, provider === "adsense" ? unit || null : null)}>
            {s.save}
          </Button>
        )}
      </div>

      {(provider === "direct" || slot.creatives.length > 0) && (
        <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">{s.creatives}</span>
            <button onClick={onAdd} className="text-sm font-medium text-primary-600 hover:underline">+ {s.addCreative}</button>
          </div>
          {slot.creatives.map((c) => {
            const live = c.active && (!c.startsAt || Date.parse(c.startsAt) <= now) && (!c.endsAt || Date.parse(c.endsAt) > now);
            return (
              <div key={c.id} className="flex items-center gap-3 rounded-lg border border-[var(--border)] p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnail */}
                <img src={toAbsolute(c.imageUrl)} alt="" className="h-10 w-20 rounded object-contain" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.name}</p>
                  <p className="truncate text-xs text-[var(--text-muted)]">
                    w{c.weight} · {c.linkUrl}
                  </p>
                </div>
                <span className={`h-2 w-2 rounded-full ${live ? "bg-success" : "bg-neutral-400"}`} title={live ? "Live" : "Not live"} />
                <button onClick={() => onEdit(c)} className="rounded-md bg-primary-600 px-2 py-1 text-xs text-white">{s.edit}</button>
                <button onClick={() => void onDelete(c)} className="rounded-md bg-danger px-2 py-1 text-xs text-white">{s.delete}</button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
