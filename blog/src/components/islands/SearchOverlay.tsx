"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type Locale, formatDate, localePath, postPath, t } from "@/lib/i18n";
import type { SearchHit } from "@/app/api/search/route";

type Mode = "recent" | "search" | "limited" | "error";

const DEBOUNCE_MS = 200;

function SearchIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

/**
 * Search pop-up (the catalog's pattern): a fake-input trigger in the page, a
 * modal with live suggestions + thumbnails.
 *
 *  - opens from the trigger, "/" or Ctrl/Cmd+K; Esc / backdrop / ✕ close it;
 *  - the query fires 200 ms after the LAST keystroke; an in-session Map makes
 *    retyping a prefix free; stale responses are dropped by sequence number
 *    (a slow answer for "shi" never overwrites the answer for "shirt");
 *  - ↑/↓ move through results, Enter opens the highlighted one — or, with
 *    nothing highlighted, goes to /search?q=… which always works, so search can
 *    degrade but never dead-end.
 * Native <dialog>: focus trap, Esc and inert background come for free.
 */
export function SearchOverlay({ locale, variant }: { locale: Locale; variant: "field" | "icon" | "hero" }) {
  const d = t(locale);
  const labels = {
    placeholder: d.searchPlaceholder,
    latest: d.searchLatest,
    noResults: d.noResults,
    all: d.searchAll,
    searching: d.searching,
    limited: d.searchLimited,
    error: d.searchError,
    close: d.close,
    clear: d.clear,
    navigate: d.navigate,
    open: d.openLabel,
  };
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [mode, setMode] = useState<Mode>("recent");
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const memo = useRef(new Map<string, { hits: SearchHit[]; mode: Mode }>());
  const seq = useRef(0);

  const mins = (n: number) => d.minRead(n);

  // Opening syncs the <dialog> directly as well as the state: if the two ever
  // disagree (dialog closed by something other than our handlers), a trigger
  // or shortcut must still open it — never be a silent no-op.
  const openIt = useCallback(() => {
    setOpen(true);
    const d = dialog.current;
    if (d && !d.open) {
      d.showModal();
      requestAnimationFrame(() => input.current?.focus());
    }
  }, []);
  const closeIt = useCallback(() => setOpen(false), []);

  // Sync the native dialog with state; focus the field once it is open.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      requestAnimationFrame(() => input.current?.focus());
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Global shortcuts: "/" (outside inputs) and Ctrl/Cmd+K.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if ((e.key === "/" && !typing && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        openIt();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openIt]);

  // Fetch: latest posts on open, live results while typing.
  useEffect(() => {
    if (!open) return;
    const term = q.normalize("NFKC").trim().toLowerCase();
    const key = `${locale}:${term.length < 2 ? "" : term}`;
    const cached = memo.current.get(key);
    const run = async () => {
      if (cached) {
        setHits(cached.hits);
        setMode(cached.mode);
        setLoading(false);
        return;
      }
      const my = ++seq.current;
      setLoading(true);
      try {
        const r = await fetch(`/blog/api/search?l=${locale}&q=${encodeURIComponent(term)}`, { cache: "no-store" });
        const body = (await r.json()) as { items: SearchHit[]; mode: Mode };
        if (my !== seq.current) return; // a newer keystroke superseded this
        if (r.ok) memo.current.set(key, { hits: body.items, mode: body.mode });
        setHits(body.items);
        setMode(body.mode);
      } catch {
        if (my === seq.current) {
          setHits([]);
          setMode("error");
        }
      } finally {
        if (my === seq.current) setLoading(false);
      }
    };
    const t = setTimeout(run, cached ? 0 : term.length < 2 && hits.length ? 0 : DEBOUNCE_MS);
    return () => clearTimeout(t);
    // `hits.length` only shortens the first debounce; it must not retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, open, locale]);

  const go = (h: SearchHit) => {
    setOpen(false);
    router.push(postPath(locale, h.slug));
  };
  const goAll = () => {
    setOpen(false);
    router.push(`${localePath(locale, "/search")}?q=${encodeURIComponent(q.trim())}`);
  };

  const trigger =
    variant === "icon" ? (
      <button
        type="button"
        onClick={openIt}
        aria-label={labels.placeholder}
        className="grid h-10 w-10 place-items-center rounded-full border border-[var(--line)] text-[var(--muted)] transition hover:text-[var(--ink)]"
      >
        <SearchIcon />
      </button>
    ) : (
      <button
        type="button"
        onClick={openIt}
        aria-label={labels.placeholder}
        className={
          variant === "hero"
            ? "mx-auto flex h-12 w-full max-w-md items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 text-start text-[var(--muted)] transition hover:border-[var(--brand)]"
            : "group flex h-10 w-44 items-center gap-2.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-start text-sm text-[var(--muted)] transition hover:border-[var(--brand)] lg:w-40 xl:w-56"
        }
      >
        <SearchIcon size={variant === "hero" ? 20 : 16} />
        <span className="min-w-0 flex-1 truncate">{labels.placeholder}</span>
        {variant === "field" && (
          <kbd className="hidden shrink-0 rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[10px] xl:block">/</kbd>
        )}
      </button>
    );

  const showList = hits.length > 0;
  const message =
    loading && !showList
      ? labels.searching
      : mode === "limited"
        ? labels.limited
        : mode === "error"
          ? labels.error
          : !showList && q.trim().length >= 2
            ? labels.noResults
            : null;

  return (
    <>
      {trigger}
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === dialog.current && closeIt()}
        aria-label={labels.placeholder}
        className="m-0 mx-auto mt-[8vh] max-h-[84vh] w-[min(94vw,640px)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-[2px]"
      >
        <div className="flex flex-col" style={{ maxHeight: "84vh" }}>
          {/* One gutter (px-5) for icon, results and footer, so every left edge
              lines up. The bar — not the input — shows focus. */}
          <div className="flex items-center gap-3 border-b-2 border-[var(--line)] px-5 transition-colors focus-within:border-[var(--brand)]">
            <span className="text-[var(--muted)]"><SearchIcon size={20} /></span>
            <input
              ref={input}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, hits.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, -1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (active >= 0 && hits[active]) go(hits[active]);
                  else if (q.trim().length >= 2) goAll();
                }
              }}
              type="text"
              role="combobox"
              aria-expanded={showList}
              aria-controls={listId}
              aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
              placeholder={labels.placeholder}
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              className="h-16 min-w-0 flex-1 bg-transparent text-lg outline-none focus:outline-none focus-visible:outline-none placeholder:text-[var(--muted)]"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  setActive(-1);
                  input.current?.focus();
                }}
                aria-label={labels.clear}
                className="grid h-7 w-7 place-items-center rounded-full bg-[var(--line)] text-[var(--muted)] transition hover:text-[var(--ink)]"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            )}
            <button
              type="button"
              onClick={closeIt}
              className="rounded-md border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
              aria-label={labels.close}
            >
              Esc
            </button>
          </div>

          <div className="min-h-0 overflow-y-auto overscroll-contain px-3 py-3">
            {mode === "recent" && showList && (
              <p className="px-2 pb-2 text-[11px] font-bold uppercase tracking-[0.15em] text-[var(--muted)]">{labels.latest}</p>
            )}
            {message && <p className="px-4 py-8 text-center text-sm text-[var(--muted)]" role="status">{message}</p>}
            <ul id={listId} role="listbox" className={showList ? "" : "hidden"}>
              {hits.map((h, i) => (
                <li key={h.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="mb-0.5">
                  <Link
                    href={postPath(locale, h.slug)}
                    onClick={() => setOpen(false)}
                    onMouseEnter={() => setActive(i)}
                    className={`flex items-center gap-4 rounded-xl p-2 transition-colors ${i === active ? "bg-[color-mix(in_oklab,var(--brand)_8%,transparent)]" : "hover:bg-[var(--surface)]"}`}
                  >
                    <span className="relative aspect-[16/9] w-[120px] shrink-0 overflow-hidden rounded-lg bg-[var(--line)]">
                      {h.cover && <Image src={h.cover} alt="" fill sizes="120px" className="object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--brand-text)]">
                        {h.category ?? " "}
                      </span>
                      <span className="line-clamp-2 font-semibold leading-snug">{h.title}</span>
                      <span className="mt-0.5 block text-xs text-[var(--muted)]">
                        {formatDate(locale, h.date)} · {mins(h.minutes)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--surface)] px-5 py-2.5 text-xs text-[var(--muted)]">
            {mode === "search" && q.trim().length >= 2 ? (
              <button type="button" onClick={goAll} className="font-semibold text-[var(--brand-text)] hover:underline">
                {labels.all} → “{q.trim()}”
              </button>
            ) : (
              <span />
            )}
            <span className="hidden items-center gap-3 sm:flex" aria-hidden>
              <span><kbd className="rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 font-mono">↑↓</kbd> {labels.navigate}</span>
              <span><kbd className="rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 font-mono">↵</kbd> {labels.open}</span>
            </span>
          </div>
        </div>
      </dialog>
    </>
  );
}
