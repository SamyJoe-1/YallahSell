"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { notify } from "@/lib/notify";
import { friendlyMessage, useResource } from "@/lib/useResource";
import { toAbsolute } from "@/lib/api/media";
import {
  blogPublicUrl,
  deleteBlogPost,
  fetchBlogCategories,
  fetchBlogPosts,
  type BlogAdminRow,
  type BlogCategory,
  type BlogPostStatus,
} from "@/lib/api/blog";
import { BlogGate, useBlogStrings, useCan } from "../_components/Gate";
import { useI18n } from "@/lib/i18n";

export default function BlogPostsPage() {
  return (
    <BlogGate permission="blog.posts.view">
      <PostsList />
    </BlogGate>
  );
}

const STATUS_TONE: Record<BlogPostStatus, string> = {
  draft: "bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200",
  scheduled: "bg-accent-100 text-accent-800",
  published: "bg-success/15 text-success",
  archived: "bg-danger/10 text-danger",
};

function PostsList() {
  const s = useBlogStrings();
  const { t } = useI18n();
  const canManage = useCan("blog.posts.manage");
  const [status, setStatus] = React.useState<BlogPostStatus | "">("");
  const [categoryId, setCategoryId] = React.useState<number | "">("");
  const [q, setQ] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [cats, setCats] = React.useState<BlogCategory[]>([]);
  const [toDelete, setToDelete] = React.useState<BlogAdminRow | null>(null);
  // Pages appended by "Load more" on top of the first page; reset whenever the
  // filters change (the first page reloads and these belong to the old query).
  const [more, setMore] = React.useState<{ key: string; rows: BlogAdminRow[]; cursor: string | null }>({ key: "", rows: [], cursor: null });
  const [removed, setRemoved] = React.useState<Set<string>>(new Set());
  const [loadingMore, setLoadingMore] = React.useState(false);

  React.useEffect(() => {
    fetchBlogCategories().then(setCats).catch(() => undefined);
  }, []);

  // Debounced title search.
  React.useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const filterKey = `${status}|${categoryId}|${query}`;
  const first = useResource(
    () => fetchBlogPosts({ status: status || null, categoryId: categoryId === "" ? null : categoryId, q: query || null }),
    [filterKey],
    { toastOnError: true },
  );
  const extra = more.key === filterKey ? more : { rows: [], cursor: null };
  const rows = [...(first.data?.items ?? []), ...extra.rows].filter((r) => !removed.has(r.id));
  const cursor = extra.rows.length ? extra.cursor : (first.data?.nextCursor ?? null);
  const total = (first.data?.total ?? 0) - removed.size;
  const loading = first.loading || loadingMore;

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const r = await fetchBlogPosts({ status: status || null, categoryId: categoryId === "" ? null : categoryId, q: query || null, cursor });
      setMore({ key: filterKey, rows: [...extra.rows, ...r.items], cursor: r.nextCursor });
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const statusLabel = (st: BlogPostStatus) => ({ draft: s.draft, scheduled: s.scheduled, published: s.publishedS, archived: s.archived })[st];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{s.posts}</h1>
          <p className="text-sm text-[var(--text-muted)]">{total.toLocaleString()} total</p>
        </div>
        {canManage && (
          <Link href="/blog-admin/posts/new">
            <Button>+ {s.newPost}</Button>
          </Link>
        )}
      </header>

      <div className="flex flex-wrap gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={s.searchPosts}
          maxLength={100}
          className="h-10 w-64 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
        />
        <select value={status} onChange={(e) => setStatus(e.target.value as BlogPostStatus | "")} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
          <option value="">{s.status}: {s.all}</option>
          {(["draft", "scheduled", "published", "archived"] as const).map((st) => (
            <option key={st} value={st}>{statusLabel(st)}</option>
          ))}
        </select>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : "")} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
          <option value="">{s.category}: {s.all}</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>{c.nameEn}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-sm">
          <thead className="border-b border-[var(--border)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="p-3 text-start">{s.title}</th>
              <th className="p-3 text-start">{s.status}</th>
              <th className="p-3 text-start">{s.category}</th>
              <th className="p-3 text-end">{s.views}</th>
              <th className="p-3 text-start">{s.updated}</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted,rgba(0,0,0,.02))]">
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    {r.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- admin thumbnail
                      <img src={toAbsolute(r.coverUrl)} alt="" className="h-10 w-16 shrink-0 rounded object-cover" loading="lazy" />
                    ) : (
                      <span className="h-10 w-16 shrink-0 rounded bg-gradient-to-br from-primary-600 to-primary-900" />
                    )}
                    <div className="min-w-0">
                      <Link href={`/blog-admin/posts/${r.id}`} className="line-clamp-1 font-medium hover:text-primary-600">
                        {r.titleEn ?? r.titleAr ?? "—"}
                        {r.featured && <span className="ms-2 text-accent-500" title="Featured">★</span>}
                      </Link>
                      <p className="line-clamp-1 text-xs text-[var(--text-muted)]" dir="rtl">{r.titleEn ? r.titleAr ?? "" : ""}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {[r.slugEn && "EN", r.slugAr && "AR"].filter(Boolean).join(" · ")} · {r.authorName}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="p-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[r.status]}`}>{statusLabel(r.status)}</span>
                  {r.status === "scheduled" && r.publishedAt && (
                    <p className="mt-1 text-xs text-[var(--text-muted)]">{new Date(r.publishedAt).toLocaleString()}</p>
                  )}
                </td>
                <td className="p-3">{r.categoryName ?? "—"}</td>
                <td className="p-3 text-end tabular-nums">{r.viewsTotal.toLocaleString()}</td>
                <td className="p-3 whitespace-nowrap text-[var(--text-muted)]">{new Date(r.updatedAt).toLocaleDateString()}</td>
                <td className="p-3">
                  <div className="flex justify-end gap-2 whitespace-nowrap">
                    {r.status === "published" && (r.slugEn || r.slugAr) && (
                      <a
                        href={blogPublicUrl(r.slugEn ? "en" : "ar", (r.slugEn ?? r.slugAr) as string)}
                        target="_blank"
                        rel="noopener"
                        className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs hover:border-primary-500"
                      >
                        {s.view}
                      </a>
                    )}
                    <Link href={`/blog-admin/posts/${r.id}`} className="rounded-md bg-primary-600 px-2.5 py-1 text-xs font-medium text-white">
                      {s.edit}
                    </Link>
                    {canManage && (
                      <button onClick={() => setToDelete(r)} className="rounded-md bg-danger px-2.5 py-1 text-xs font-medium text-white">
                        {s.delete}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="p-10 text-center text-[var(--text-muted)]">{s.noData}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {cursor && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={loading} onClick={() => void loadMore()}>
            {s.loadMore}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={s.delete}
        body={s.confirmDelete}
        t={t}
        tone="danger"
        confirmLabel={s.delete}
        onConfirm={async () => {
          if (!toDelete) return;
          try {
            await deleteBlogPost(toDelete.id);
            setRemoved((r) => new Set(r).add(toDelete.id));
            setToDelete(null);
          } catch (e) {
            notify.error(friendlyMessage(e).message);
          }
        }}
      />
    </div>
  );
}
