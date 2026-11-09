"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, FolderTree } from "lucide-react";
import { Switch } from "@/components/ui/Switch";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { setStoreCategories, type StoreCategory, type StoreSettings } from "@/lib/api/landing";
import { Panel } from "./hub-ui";

/**
 * Categories come from the platform catalogue (each product has exactly one),
 * so the seller CURATES rather than creates: which show in his store's menu,
 * circles and home rows, and in what order. Every change saves at once.
 */
export function CategoriesTab({ s, merchantId }: { s: StoreSettings; merchantId?: string }) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<StoreCategory[]>(s.categories);

  const persist = async (next: StoreCategory[]) => {
    const prev = rows;
    setRows(next);
    try {
      await setStoreCategories(
        next.map((c) => ({ id: c.id, visible: c.visible, name: c.customName ?? null })),
        merchantId,
      );
    } catch (e) {
      setRows(prev);
      notify.error(friendlyMessage(e).message);
    }
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    void persist(next);
  };

  return (
    <Panel title={t("hub.cats.title")} hint={t("hub.cats.hint")}>
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-[var(--text-muted)]">
          <FolderTree className="h-8 w-8" />
          {t("hub.cats.empty")}
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {rows.map((c, i) => (
            <li
              key={c.id}
              className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-2.5"
              data-off={!c.visible ? "1" : undefined}
            >
              {c.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.image} alt="" className="h-10 w-10 shrink-0 rounded-full border border-[var(--border)] object-cover" />
              ) : (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--surface-muted)] text-sm font-semibold">
                  {c.name.slice(0, 1)}
                </span>
              )}
              <span className={`min-w-0 flex-1 ${c.visible ? "" : "opacity-50"}`}>
                <input
                  key={`${c.id}:${c.customName ?? ""}`}
                  defaultValue={c.customName ?? c.originalName ?? c.name}
                  maxLength={60}
                  aria-label={t("hub.cats.rename")}
                  title={t("hub.cats.rename")}
                  className="block w-full truncate rounded border border-transparent bg-transparent px-1 text-sm font-medium hover:border-[var(--border)] focus:border-[var(--border)] focus:outline-none"
                  onBlur={(e) => {
                    const v = e.target.value.replace(/\s+/g, " ").trim();
                    const original = c.originalName ?? c.name;
                    const next = v && v !== original ? v : null;
                    if (next === (c.customName ?? null)) {
                      e.target.value = c.customName ?? original;
                      return;
                    }
                    void persist(
                      rows.map((r) =>
                        r.id === c.id ? { ...r, customName: next, name: next ?? original } : r,
                      ),
                    );
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                />
                <span className="block truncate px-1 text-xs text-[var(--text-muted)]">
                  {c.customName
                    ? t("hub.cats.original").replace("{name}", c.originalName ?? "")
                    : t("hub.cats.count").replace("{n}", String(c.count))}
                  {c.customName ? ` · ${t("hub.cats.count").replace("{n}", String(c.count))}` : ""}
                </span>
              </span>
              <Switch
                checked={c.visible}
                onCheckedChange={(v) => void persist(rows.map((r) => (r.id === c.id ? { ...r, visible: v } : r)))}
                aria-label={t("store.show")}
              />
              <span className="flex flex-col">
                <button type="button" className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]" onClick={() => move(i, -1)} aria-label="↑">
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]" onClick={() => move(i, 1)} aria-label="↓">
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
