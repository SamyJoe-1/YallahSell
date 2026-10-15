"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { GraphQLError } from "@/lib/graphql";
import { MEDIA_IMAGE_ACCEPT, toAbsolute, uploadMedia } from "@/lib/api/media";
import {
  blogPublicUrl,
  fetchBlogCategories,
  saveBlogPost,
  setBlogPostStatus,
  toUploadPath,
  type BlogAdminPost,
  type BlogCategory,
  type BlogLocale,
} from "@/lib/api/blog";
import { useBlogStrings, useCan } from "./Gate";
import { seoChecks, slugify, type EditorStats } from "./seo";
import "./editor.css";

// The editor is heavy (ProseMirror) and client-only: keep it out of the
// dashboard's shared bundle.
const RichEditor = dynamic(() => import("./RichEditor").then((m) => m.RichEditor), {
  ssr: false,
  loading: () => <div className="min-h-[480px] animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />,
});

const EMPTY_DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

interface Tr {
  locale: BlogLocale;
  slug: string;
  slugTouched: boolean;
  title: string;
  excerpt: string;
  metaTitle: string;
  metaDescription: string;
  coverAlt: string;
  contentJson: string;
  stats: EditorStats;
}
const blankStats: EditorStats = { words: 0, h2: 0, images: 0, imagesNoAlt: 0, links: 0, internalLinks: 0, faq: 0 };
const blankTr = (locale: BlogLocale): Tr => ({
  locale,
  slug: "",
  slugTouched: false,
  title: "",
  excerpt: "",
  metaTitle: "",
  metaDescription: "",
  coverAlt: "",
  contentJson: EMPTY_DOC,
  stats: blankStats,
});

function newIdemKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PostEditor({ initial }: { initial: BlogAdminPost | null }) {
  const s = useBlogStrings();
  const router = useRouter();
  const canPublish = useCan("blog.posts.publish");
  const [post, setPost] = React.useState<BlogAdminPost | null>(initial);
  const [categories, setCategories] = React.useState<BlogCategory[]>([]);
  const [categoryId, setCategoryId] = React.useState<number | null>(initial?.categoryId ?? null);
  const [featured, setFeatured] = React.useState(initial?.featured ?? false);
  const [cover, setCover] = React.useState<{ url: string | null; w: number | null; h: number | null }>({
    url: initial?.coverUrl ?? null,
    w: initial?.coverWidth ?? null,
    h: initial?.coverHeight ?? null,
  });
  const [trs, setTrs] = React.useState<Tr[]>(() =>
    initial?.translations.length
      ? initial.translations.map((t) => ({
          ...blankTr(t.locale),
          ...t,
          metaTitle: t.metaTitle ?? "",
          metaDescription: t.metaDescription ?? "",
          coverAlt: t.coverAlt ?? "",
          slugTouched: true,
        }))
      : [blankTr("en")],
  );
  const [active, setActive] = React.useState<BlogLocale>(trs[0].locale);
  const [busy, setBusy] = React.useState<null | "save" | "status">(null);
  const [scheduleAt, setScheduleAt] = React.useState(toLocalInput(initial?.status === "scheduled" ? initial.publishedAt : null));
  const [uploading, setUploading] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const idem = React.useRef(newIdemKey());

  React.useEffect(() => {
    fetchBlogCategories().then(setCategories).catch(() => undefined);
  }, []);

  // Leaving with unsaved edits asks first.
  React.useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const tr = trs.find((t) => t.locale === active) ?? trs[0];
  const patch = (locale: BlogLocale, p: Partial<Tr>) => {
    setDirty(true);
    setTrs((all) =>
      all.map((t) => {
        if (t.locale !== locale) return t;
        const next = { ...t, ...p };
        // The slug follows the title until the editor types one by hand.
        if (p.title !== undefined && !t.slugTouched) next.slug = slugify(p.title);
        return next;
      }),
    );
  };
  const onEditorChange = React.useCallback(
    (locale: BlogLocale) => (json: string, stats: EditorStats) => {
      setTrs((all) => all.map((t) => (t.locale === locale ? { ...t, contentJson: json, stats } : t)));
      setDirty(true);
    },
    [],
  );
  const editorHandlers = React.useMemo(
    () => ({ en: onEditorChange("en"), ar: onEditorChange("ar") }),
    [onEditorChange],
  );

  const addLocale = (l: BlogLocale) => {
    setTrs((all) => [...all, blankTr(l)]);
    setActive(l);
    setDirty(true);
  };
  const removeLocale = (l: BlogLocale) => {
    if (trs.length === 1) return;
    setTrs((all) => all.filter((t) => t.locale !== l));
    setActive(trs.find((t) => t.locale !== l)!.locale);
    setDirty(true);
  };

  const onCover = async (file: File) => {
    setUploading(true);
    try {
      const url = await uploadMedia(file, "blog");
      const size = await new Promise<{ w: number; h: number } | null>((res) => {
        const u = URL.createObjectURL(file);
        const img = new window.Image();
        img.onload = () => {
          res({ w: img.naturalWidth, h: img.naturalHeight });
          URL.revokeObjectURL(u);
        };
        img.onerror = () => res(null);
        img.src = u;
      });
      setCover({ url: toUploadPath(url), w: size?.w ?? null, h: size?.h ?? null });
      setDirty(true);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setUploading(false);
    }
  };

  const handleError = (e: unknown) => {
    if (e instanceof GraphQLError && e.code === "CONFLICT" && /changed by someone/i.test(e.message)) {
      notify.error(s.conflict);
    } else {
      notify.error(friendlyMessage(e).message);
    }
  };

  const save = async (): Promise<BlogAdminPost | null> => {
    setBusy("save");
    try {
      const saved = await saveBlogPost({
        id: post?.id ?? null,
        version: post?.version ?? null,
        categoryId,
        featured,
        coverUrl: cover.url,
        coverWidth: cover.w,
        coverHeight: cover.h,
        idempotencyKey: post ? null : idem.current,
        translations: trs.map((t) => ({
          locale: t.locale,
          slug: t.slug,
          title: t.title,
          excerpt: t.excerpt,
          metaTitle: t.metaTitle || null,
          metaDescription: t.metaDescription || null,
          coverAlt: t.coverAlt || null,
          contentJson: t.contentJson,
        })),
      });
      setPost(saved);
      setDirty(false);
      notify.success(s.saved);
      if (!post) router.replace(`/blog-admin/posts/${saved.id}`);
      return saved;
    } catch (e) {
      handleError(e);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const changeStatus = async (status: "published" | "draft" | "scheduled") => {
    const current = dirty || !post ? await save() : post;
    if (!current) return;
    setBusy("status");
    try {
      const next = await setBlogPostStatus({
        id: current.id,
        version: current.version,
        status,
        publishedAt: status === "scheduled" && scheduleAt ? new Date(scheduleAt).toISOString() : null,
      });
      setPost(next);
      notify.success(s.saved);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  };

  const checks = seoChecks(tr, Boolean(cover.url));
  const passed = checks.filter((c) => c.ok).length;
  const statusLabel = post ? { draft: s.draft, scheduled: s.scheduled, published: s.publishedS, archived: s.archived }[post.status] : s.draft;
  const metaTitle = (tr.metaTitle || tr.title || "Untitled").slice(0, 60);
  const metaDesc = (tr.metaDescription || tr.excerpt).slice(0, 160);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        {/* Language tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {trs.map((t) => (
            <button
              key={t.locale}
              type="button"
              onClick={() => setActive(t.locale)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${active === t.locale ? "bg-primary-600 text-white" : "border border-[var(--border)]"}`}
            >
              {t.locale === "en" ? s.english : s.arabic}
            </button>
          ))}
          {(["en", "ar"] as BlogLocale[])
            .filter((l) => !trs.some((t) => t.locale === l))
            .map((l) => (
              <button key={l} type="button" onClick={() => addLocale(l)} className="rounded-full border border-dashed border-[var(--border)] px-4 py-1.5 text-sm text-[var(--text-muted)]">
                + {s.addLanguage} {l === "en" ? s.english : s.arabic}
              </button>
            ))}
          {trs.length > 1 && (
            <button type="button" onClick={() => removeLocale(active)} className="ms-auto text-xs text-[var(--text-muted)] hover:text-danger">
              {s.removeLanguage}
            </button>
          )}
        </div>

        <div key={tr.locale} dir={tr.locale === "ar" ? "rtl" : "ltr"} className="space-y-4">
          <Input
            label={s.title}
            value={tr.title}
            maxLength={200}
            required
            onChange={(e) => patch(tr.locale, { title: e.target.value })}
            className="text-lg font-semibold"
          />
          <Input
            label={s.slug}
            value={tr.slug}
            maxLength={160}
            required
            hint={post || tr.slug ? blogPublicUrl(tr.locale, tr.slug || "…") : undefined}
            onChange={(e) => patch(tr.locale, { slug: slugify(e.target.value, true), slugTouched: true })}
          />
          <Textarea
            label={s.excerpt}
            value={tr.excerpt}
            maxLength={400}
            rows={3}
            required
            onChange={(e) => patch(tr.locale, { excerpt: e.target.value })}
          />
          <RichEditor
            key={`${post?.id ?? "new"}-${tr.locale}`}
            value={tr.contentJson}
            onChange={editorHandlers[tr.locale]}
            dir={tr.locale === "ar" ? "rtl" : "ltr"}
            placeholder={tr.locale === "ar" ? "اكتب المقال هنا…" : "Write the article…"}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label={s.metaTitle}
              value={tr.metaTitle}
              maxLength={70}
              hint={`${tr.metaTitle.length}/60`}
              onChange={(e) => patch(tr.locale, { metaTitle: e.target.value })}
            />
            <Input
              label={s.coverAlt}
              value={tr.coverAlt}
              maxLength={200}
              onChange={(e) => patch(tr.locale, { coverAlt: e.target.value })}
            />
          </div>
          <Textarea
            label={s.metaDescription}
            value={tr.metaDescription}
            maxLength={170}
            rows={2}
            hint={`${tr.metaDescription.length}/160`}
            onChange={(e) => patch(tr.locale, { metaDescription: e.target.value })}
          />
        </div>
      </div>

      {/* Side panel */}
      <aside className="space-y-5">
        <div className="sticky top-4 space-y-5">
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">{s.status}</span>
              <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
                {statusLabel}
              </span>
            </div>
            <div className="mt-4 grid gap-2">
              <Button onClick={() => void save()} loading={busy === "save"} disabled={!!busy} variant="secondary">
                {s.save}
              </Button>
              {canPublish && post?.status !== "published" && (
                <Button onClick={() => void changeStatus("published")} loading={busy === "status"} disabled={!!busy}>
                  {s.publish}
                </Button>
              )}
              {canPublish && (post?.status === "published" || post?.status === "scheduled") && (
                <Button onClick={() => void changeStatus("draft")} disabled={!!busy} variant="ghost">
                  {s.unpublish}
                </Button>
              )}
              {canPublish && post?.status !== "published" && (
                <div className="mt-2 grid gap-2 border-t border-[var(--border)] pt-3">
                  <label className="text-xs font-medium text-[var(--text-muted)]" htmlFor="sched">{s.scheduleAt}</label>
                  <input
                    id="sched"
                    type="datetime-local"
                    value={scheduleAt}
                    onChange={(e) => setScheduleAt(e.target.value)}
                    className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                  />
                  <Button variant="secondary" disabled={!scheduleAt || !!busy} onClick={() => void changeStatus("scheduled")}>
                    {s.schedule}
                  </Button>
                </div>
              )}
              {post?.status === "published" && (
                <a
                  href={blogPublicUrl(tr.locale, post.translations.find((x) => x.locale === tr.locale)?.slug ?? tr.slug)}
                  target="_blank"
                  rel="noopener"
                  className="text-center text-sm font-medium text-primary-600 hover:underline"
                >
                  {s.view} ↗
                </a>
              )}
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <label className="block text-sm font-semibold" htmlFor="cat">{s.category}</label>
            <select
              id="cat"
              value={categoryId ?? ""}
              onChange={(e) => {
                setCategoryId(e.target.value ? Number(e.target.value) : null);
                setDirty(true);
              }}
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
            >
              <option value="">{s.none}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameEn} · {c.nameAr}
                </option>
              ))}
            </select>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm">{s.featured}</span>
              <Switch
                checked={featured}
                onCheckedChange={(v) => {
                  setFeatured(v);
                  setDirty(true);
                }}
                aria-label={s.featured}
              />
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <span className="text-sm font-semibold">{s.cover}</span>
            {cover.url && (
              // eslint-disable-next-line @next/next/no-img-element -- admin preview of an upload
              <img src={toAbsolute(cover.url)} alt="" className="aspect-video w-full rounded-lg object-cover" />
            )}
            <label className="block cursor-pointer rounded-lg border border-dashed border-[var(--border)] p-3 text-center text-sm text-[var(--text-muted)] hover:border-primary-500">
              {uploading ? "…" : s.uploadCover}
              <input
                type="file"
                hidden
                accept={MEDIA_IMAGE_ACCEPT}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void onCover(f);
                }}
              />
            </label>
            <p className="text-xs text-[var(--text-muted)]">1600×900 (16:9) · WebP/JPG</p>
          </section>

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">{s.preview}</span>
            <div className="mt-2" dir={tr.locale === "ar" ? "rtl" : "ltr"}>
              <p className="truncate text-xs text-[#188038]">yallahsell.com › blog › {tr.slug || "…"}</p>
              <p className="line-clamp-1 text-[17px] text-[#1a0dab] dark:text-[#8ab4f8]">{metaTitle}</p>
              <p className="line-clamp-2 text-xs text-[var(--text-muted)]">{metaDesc || "—"}</p>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">{s.seo}</span>
              <span className={`text-sm font-bold ${passed === checks.length ? "text-success" : passed >= checks.length - 2 ? "text-warning" : "text-danger"}`}>
                {passed}/{checks.length}
              </span>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm">
              {checks.map((c) => (
                <li key={c.key} className="flex gap-2">
                  <span aria-hidden className={c.ok ? "text-success" : "text-warning"}>{c.ok ? "✓" : "!"}</span>
                  <span className={c.ok ? "text-[var(--text-muted)]" : ""}>{c.label}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
}
