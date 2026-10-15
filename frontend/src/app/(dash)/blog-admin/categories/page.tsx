"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { notify } from "@/lib/notify";
import { friendlyMessage, useResource } from "@/lib/useResource";
import { useI18n } from "@/lib/i18n";
import { deleteBlogCategory, fetchBlogCategories, saveBlogCategory, type BlogCategory } from "@/lib/api/blog";
import { BlogGate, useBlogStrings } from "../_components/Gate";
import { slugify } from "../_components/seo";

export default function BlogCategoriesPage() {
  return (
    <BlogGate permission="blog.categories.manage">
      <Categories />
    </BlogGate>
  );
}

type Draft = Omit<BlogCategory, "id" | "postsCount"> & { id: number | null };
const empty: Draft = { id: null, slug: "", nameEn: "", nameAr: "", descriptionEn: "", descriptionAr: "", sortOrder: 0 };

function Categories() {
  const s = useBlogStrings();
  const { t } = useI18n();
  const { data: rows, reload } = useResource<BlogCategory[]>(fetchBlogCategories, [], { toastOnError: true });
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [toDelete, setToDelete] = React.useState<BlogCategory | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});


  const validate = (d: Draft) => {
    const e: Record<string, string> = {};
    if (d.slug.length < 2) e.slug = "≥ 2 characters";
    if (d.nameEn.trim().length < 2) e.nameEn = "≥ 2 characters";
    if (d.nameAr.trim().length < 2) e.nameAr = "≥ 2 characters";
    return e;
  };

  const submit = async () => {
    if (!draft) return;
    const e = validate(draft);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await saveBlogCategory({
        ...draft,
        descriptionEn: draft.descriptionEn || null,
        descriptionAr: draft.descriptionAr || null,
      });
      setDraft(null);
      reload();
    } catch (err) {
      const msg = friendlyMessage(err).message;
      if (/slug/i.test(msg)) setErrors({ slug: msg });
      else notify.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{s.categories}</h1>
        <Button
          onClick={() => {
            setDraft({ ...empty, sortOrder: rows?.length ?? 0 });
            setSlugTouched(false);
            setErrors({});
          }}
        >
          + {s.addCategory}
        </Button>
      </header>

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-sm">
          <thead className="border-b border-[var(--border)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="p-3 text-start">{s.sort}</th>
              <th className="p-3 text-start">{s.nameEn}</th>
              <th className="p-3 text-start">{s.nameAr}</th>
              <th className="p-3 text-start">{s.slug}</th>
              <th className="p-3 text-end">{s.postsCount}</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows?.map((c) => (
              <tr key={c.id} className="border-b border-[var(--border)] last:border-0">
                <td className="p-3 tabular-nums">{c.sortOrder}</td>
                <td className="p-3 font-medium">{c.nameEn}</td>
                <td className="p-3" dir="rtl">{c.nameAr}</td>
                <td className="p-3 font-mono text-xs">{c.slug}</td>
                <td className="p-3 text-end tabular-nums">{c.postsCount}</td>
                <td className="p-3">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => {
                        setDraft({ ...c, descriptionEn: c.descriptionEn ?? "", descriptionAr: c.descriptionAr ?? "" });
                        setSlugTouched(true);
                        setErrors({});
                      }}
                      className="rounded-md bg-primary-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      {s.edit}
                    </button>
                    <button onClick={() => setToDelete(c)} className="rounded-md bg-danger px-2.5 py-1 text-xs font-medium text-white">
                      {s.delete}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="p-10 text-center text-[var(--text-muted)]">{s.noData}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={!!draft}
        onClose={() => !saving && setDraft(null)}
        busy={saving}
        title={draft?.id ? s.edit : s.addCategory}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={saving}>✕</Button>
            <Button onClick={() => void submit()} loading={saving}>{s.save}</Button>
          </div>
        }
      >
        {draft && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={s.nameEn}
              value={draft.nameEn}
              maxLength={120}
              required
              error={errors.nameEn}
              onChange={(e) =>
                setDraft({ ...draft, nameEn: e.target.value, slug: slugTouched ? draft.slug : slugify(e.target.value) })
              }
            />
            <Input label={s.nameAr} dir="rtl" value={draft.nameAr} maxLength={120} required error={errors.nameAr} onChange={(e) => setDraft({ ...draft, nameAr: e.target.value })} />
            <Input
              label={s.slug}
              value={draft.slug}
              maxLength={80}
              required
              error={errors.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setDraft({ ...draft, slug: slugify(e.target.value, true) });
              }}
            />
            <Input label={s.sort} type="number" min={0} max={10000} value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: Math.max(0, Number(e.target.value) || 0) })} />
            <Input label={s.descEn} value={draft.descriptionEn ?? ""} maxLength={300} onChange={(e) => setDraft({ ...draft, descriptionEn: e.target.value })} className="sm:col-span-2" />
            <Input label={s.descAr} dir="rtl" value={draft.descriptionAr ?? ""} maxLength={300} onChange={(e) => setDraft({ ...draft, descriptionAr: e.target.value })} />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={s.delete}
        body={s.confirmDeleteCat}
        tone="danger"
        confirmLabel={s.delete}
        t={t}
        onConfirm={async () => {
          if (!toDelete) return;
          try {
            await deleteBlogCategory(toDelete.id);
            setToDelete(null);
            reload();
          } catch (e) {
            notify.error(friendlyMessage(e).message);
          }
        }}
      />
    </div>
  );
}
