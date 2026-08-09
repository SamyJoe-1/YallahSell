"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import {
  DateTimeField,
  NumberField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { DraftNotice } from "@/components/form/DraftNotice";
import { maxLength, notBefore, useEntityForm, type FormSchema } from "@/lib/form";
import { saveBanner } from "@/lib/api/admin-mutations";
import { fetchBanner, type AdminBannerRow } from "@/lib/api/admin";

/**
 * Create AND edit a banner — a PAGE, not a dialog.
 *
 * This one had the strongest case of the three for moving: nine media slots,
 * three alt texts, a scheduling window and a link target. It never belonged in
 * an overlay you can dismiss by clicking slightly off-target.
 */

interface BannerValues extends Record<string, unknown> {
  altAr: string;
  altEn: string;
  altRu: string;
  imageAr: string;
  imageEn: string;
  imageRu: string;
  imageMobileAr: string;
  imageMobileEn: string;
  imageMobileRu: string;
  href: string;
  startsAt: string;
  endsAt: string;
  isExternal: boolean;
  active: boolean;
  sortOrder: number;
}

const LOCALES = [
  { key: "En" as const, label: "EN" },
  { key: "Ar" as const, label: "AR" },
  { key: "Ru" as const, label: "RU" },
];

/**
 * Nothing here is required, and that is correct: artwork is per-locale because
 * banners have text baked into the image, so a campaign legitimately ships one
 * language at a time and a half-filled banner is a valid draft.
 *
 * The one real constraint is the window — a schedule that ends before it starts
 * is a banner that never shows, which is silent breakage rather than an error.
 */
const ALT = { rules: [maxLength(255)] };
const MEDIA = { rules: [] };

const SCHEMA: FormSchema<BannerValues> = {
  altEn: { label: "Alt text (English)", ...ALT },
  altAr: { label: "Alt text (Arabic)", ...ALT },
  altRu: { label: "Alt text (Russian)", ...ALT },
  imageEn: { label: "Desktop art (English)", ...MEDIA },
  imageAr: { label: "Desktop art (Arabic)", ...MEDIA },
  imageRu: { label: "Desktop art (Russian)", ...MEDIA },
  imageMobileEn: { label: "Mobile art (English)", ...MEDIA },
  imageMobileAr: { label: "Mobile art (Arabic)", ...MEDIA },
  imageMobileRu: { label: "Mobile art (Russian)", ...MEDIA },
  href: { label: "Link", rules: [maxLength(500)] },
  startsAt: { label: "Starts", rules: [] },
  endsAt: { label: "Ends", rules: [notBefore("startsAt", "the start date")] },
  isExternal: { label: "External link", rules: [] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
};

const EMPTY: BannerValues = {
  altAr: "",
  altEn: "",
  altRu: "",
  imageAr: "",
  imageEn: "",
  imageRu: "",
  imageMobileAr: "",
  imageMobileEn: "",
  imageMobileRu: "",
  href: "",
  startsAt: "",
  endsAt: "",
  isExternal: false,
  active: true,
  sortOrder: 0,
};

function seed(row: AdminBannerRow | null): BannerValues {
  if (!row) return EMPTY;
  return {
    altAr: row.altAr ?? "",
    altEn: row.altEn ?? "",
    altRu: row.altRu ?? "",
    imageAr: row.imageAr ?? "",
    imageEn: row.imageEn ?? "",
    imageRu: row.imageRu ?? "",
    imageMobileAr: row.imageMobileAr ?? "",
    imageMobileEn: row.imageMobileEn ?? "",
    imageMobileRu: row.imageMobileRu ?? "",
    href: row.href ?? "",
    // `datetime-local` wants `YYYY-MM-DDTHH:mm`; the API returns full ISO.
    startsAt: row.startsAt?.slice(0, 16) ?? "",
    endsAt: row.endsAt?.slice(0, 16) ?? "",
    isExternal: row.isExternal ?? false,
    active: row.active ?? true,
    sortOrder: row.sortOrder ?? 0,
  };
}

export function BannerForm({ bannerId }: { bannerId?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const isEdit = bannerId !== undefined;

  const [tab, setTab] = React.useState<"En" | "Ar" | "Ru">("En");
  const [row, setRow] = React.useState<AdminBannerRow | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(!isEdit);

  const form = useEntityForm<BannerValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "banners",
    successMessage: isEdit ? "Banner updated" : "Banner created",
    draft: { key: isEdit ? `banner:${bannerId}` : "banner:new" },
    onSubmit: async (v) => {
      const opt = (s: string): string | undefined => s.trim() || undefined;
      await saveBanner({
        ...(bannerId ? { id: Number(bannerId) } : {}),
        altAr: opt(v.altAr),
        altEn: opt(v.altEn),
        altRu: opt(v.altRu),
        imageAr: opt(v.imageAr),
        imageEn: opt(v.imageEn),
        imageRu: opt(v.imageRu),
        imageMobileAr: opt(v.imageMobileAr),
        imageMobileEn: opt(v.imageMobileEn),
        imageMobileRu: opt(v.imageMobileRu),
        href: opt(v.href),
        isExternal: v.isExternal,
        active: v.active,
        sortOrder: v.sortOrder,
        startsAt: v.startsAt ? new Date(v.startsAt).toISOString() : undefined,
        endsAt: v.endsAt ? new Date(v.endsAt).toISOString() : undefined,
      });
    },
  });

  const { reset } = form;

  React.useEffect(() => {
    if (!isEdit) {
      reset(seed(null));
      return;
    }
    let live = true;
    fetchBanner(bannerId)
      .then((b) => {
        if (!live) return;
        setRow(b);
        reset(seed(b));
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setLoadError(
          e instanceof Error ? e.message : "Could not load this banner.",
        );
        setReady(true);
      });
    return () => {
      live = false;
    };
  }, [isEdit, bannerId, reset]);

  const save = async (): Promise<void> => {
    if (await form.submit()) router.push("/banners");
  };

  /**
   * The nine media slots and three alt texts are addressed by locale suffix.
   * A cast is needed because the key is assembled at runtime — it is checked
   * against the schema by `form.field`, which throws on an unknown key, so a
   * typo here fails loudly on render rather than silently skipping validation.
   */
  const localized = (base: string): keyof BannerValues & string =>
    `${base}${tab}` as keyof BannerValues & string;

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Link href="/banners">
          <Button size="sm" variant="outline" className="mt-3">
            ← Banners
          </Button>
        </Link>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {isEdit ? (row?.altEn ?? `Banner ${bannerId}`) : "Add banner"}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            Artwork per locale, link target and schedule
          </p>
        </div>
        <Link href="/banners">
          <Button size="sm" variant="outline">
            ← Banners
          </Button>
        </Link>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Artwork is per-locale because banners have text baked into the
              image, so a campaign legitimately ships one language at a time.
              Tabs keep nine media slots from becoming an endless scroll. */}
          <div className="flex gap-1 sm:col-span-2" role="tablist">
            {LOCALES.map((l) => (
              <button
                key={l.key}
                type="button"
                role="tab"
                aria-selected={tab === l.key}
                onClick={() => setTab(l.key)}
                className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-semibold transition ${
                  tab === l.key
                    ? "bg-[var(--color-primary)] text-white"
                    : "bg-[var(--surface-2)] text-[var(--text-body)]"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <TextField
            {...form.field(localized("alt"))}
            wide
            value={String(form.values[localized("alt")])}
            onChange={(v) => form.setValue(localized("alt"), v)}
            maxLength={255}
            hint="Describes the image for screen readers and when art fails to load"
          />
          <MediaInput
            {...form.field(localized("image"))}
            value={String(form.values[localized("image")])}
            onChange={(v) => form.setValue(localized("image"), v)}
            folder="banners"
          />
          <MediaInput
            {...form.field(localized("imageMobile"))}
            value={String(form.values[localized("imageMobile")])}
            onChange={(v) => form.setValue(localized("imageMobile"), v)}
            folder="banners"
          />

          <TextField
            {...form.field("href")}
            wide
            value={form.values.href}
            onChange={(v) => form.setValue("href", v)}
            maxLength={500}
          />
          <SwitchField
            label="External link"
            wide
            value={form.values.isExternal}
            onChange={(v) => form.setValue("isExternal", v)}
            hint="Links into the dropshipping app rather than a route in this site"
          />

          <DateTimeField
            {...form.field("startsAt")}
            value={form.values.startsAt}
            onChange={(v) => form.setValue("startsAt", v)}
          />
          <DateTimeField
            {...form.field("endsAt")}
            value={form.values.endsAt}
            onChange={(v) => form.setValue("endsAt", v)}
          />

          <NumberField
            {...form.field("sortOrder")}
            value={form.values.sortOrder}
            onChange={(v) => form.setValue("sortOrder", v)}
            min={0}
          />
          <SwitchField
            label={t("col.active")}
            value={form.values.active}
            onChange={(v) => form.setValue("active", v)}
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/banners">
          <Button size="sm" variant="outline" disabled={form.busy}>
            {t("common.cancel")}
          </Button>
        </Link>
        <Button size="sm" onClick={() => void save()} disabled={form.busy}>
          {form.busy && <Spinner />}
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
