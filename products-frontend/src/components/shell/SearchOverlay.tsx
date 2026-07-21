"use client";

/**
 * Full search experience — a modal over the page, opened from the navbar's
 * fake-input trigger.
 *
 * Two search modes side by side:
 *   1. Text — fuzzy live suggestions with product thumbnails. The query fires
 *      only after the keyboard has been quiet for 100ms (per spec: suggest
 *      after the LAST keystroke, never mid-burst), and an in-session Map memo
 *      makes retyping a previous prefix free. Stale responses are discarded by
 *      sequence number — a slow response for "shir" can never overwrite the
 *      results for "shirt".
 *   2. Image — drag/drop or upload, with optional text. The drop zone is fully
 *      built; the backend endpoint is not live yet, so the zone states that
 *      honestly instead of pretending (stub-by-design, wired later).
 *
 * Enter (or "see all") always works, even with zero suggestions: it routes to
 * /all-products?q=… — search can degrade, but it can never dead-end.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { fetchSuggestions, type SearchSuggestion } from "@/lib/catalog";
import { cn } from "@/lib/cn";
import { SearchIcon } from "./Navbar";

const DEBOUNCE_MS = 100;

export function SearchOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [q, setQ] = React.useState("");
  const [suggestions, setSuggestions] = React.useState<SearchSuggestion[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [mode, setMode] = React.useState<"text" | "image">("text");
  const [dragOver, setDragOver] = React.useState(false);
  const [imageName, setImageName] = React.useState<string | null>(null);

  // Session memo: identical normalized queries never refetch. The backend
  // caches too — this just saves the round-trip entirely.
  const memo = React.useRef(new Map<string, SearchSuggestion[]>());
  const seq = React.useRef(0);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (open) {
      // Focus after the paint that mounts the overlay.
      requestAnimationFrame(() => inputRef.current?.focus());
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const runSearch = React.useCallback(
    (raw: string) => {
      const norm = raw.trim().toLowerCase();
      if (norm.length < 2) {
        setSuggestions([]);
        setLoading(false);
        return;
      }
      const cached = memo.current.get(norm);
      if (cached) {
        setSuggestions(cached);
        setLoading(false);
        return;
      }
      const mySeq = ++seq.current;
      setLoading(true);
      fetchSuggestions(norm, locale)
        .then((res) => {
          if (mySeq !== seq.current) return; // stale — a newer query superseded us
          memo.current.set(norm, res);
          setSuggestions(res);
        })
        .catch(() => {
          if (mySeq === seq.current) setSuggestions([]);
        })
        .finally(() => {
          if (mySeq === seq.current) setLoading(false);
        });
    },
    [locale],
  );

  const onChange = (value: string) => {
    setQ(value);
    // Debounce from the LAST keystroke: each keydown pushes the fire time back.
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => runSearch(value), DEBOUNCE_MS);
  };

  const goToListing = () => {
    const query = q.trim();
    onClose();
    router.push(
      query ? `/all-products?q=${encodeURIComponent(query)}` : "/all-products",
    );
  };

  const goToProduct = (slug: string) => {
    onClose();
    router.push(`/product/${slug}`);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--scrim)] p-4 pt-[8vh] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t("search.title")}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xl)]">
        {/* Mode tabs */}
        <div className="flex items-center gap-1 border-b border-[var(--border)] px-3 pt-3">
          {(["text", "image"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "rounded-t-[var(--radius-sm)] px-4 py-2 text-sm font-semibold transition-colors",
                mode === m
                  ? "border-b-2 border-primary-500 text-primary-600 dark:text-primary-300"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]",
              )}
            >
              {m === "text" ? t("search.byText") : t("search.byImage")}
            </button>
          ))}
          <button
            type="button"
            onClick={onClose}
            className="ms-auto grid h-8 w-8 place-items-center rounded-full text-[var(--text-faint)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Image drop zone (image mode only) */}
        {mode === "image" && (
          <div className="px-4 pt-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files[0];
                if (file?.type.startsWith("image/")) setImageName(file.name);
              }}
              className={cn(
                "relative grid place-items-center rounded-[var(--radius-lg)] border-2 border-dashed px-6 py-8 text-center transition-colors",
                dragOver
                  ? "border-primary-400 bg-primary-50/50 dark:bg-primary-950/30"
                  : "border-[var(--border)] bg-[var(--surface-muted)]",
              )}
            >
              <input
                type="file"
                accept="image/*"
                className="absolute inset-0 cursor-pointer opacity-0"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setImageName(file.name);
                }}
                aria-label={t("search.byImage")}
              />
              <div className="pointer-events-none">
                <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-full bg-primary-100 text-primary-600 dark:bg-primary-900/50 dark:text-primary-300">
                  <SearchIcon className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium">
                  {imageName ?? t("search.imageHint")}
                </p>
                <p className="mt-1 text-xs text-[var(--text-faint)]">
                  {t("search.imageSoon")}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Text input — real one */}
        <form
          className="flex items-center gap-3 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            goToListing();
          }}
        >
          <SearchIcon className="h-5 w-5 shrink-0 text-[var(--text-faint)]" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => onChange(e.target.value)}
            // Explicit Enter handling — implicit form submission is unreliable
            // across environments for a button-less form; Enter must ALWAYS
            // reach the listing (spec: search can never dead-end).
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                goToListing();
              }
            }}
            placeholder={
              mode === "image"
                ? t("search.optionalText")
                : t("nav.searchPlaceholder")
            }
            className="h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--text-faint)]"
            autoComplete="off"
            spellCheck={false}
          />
          {loading && (
            <span
              className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[var(--border)] border-t-primary-500"
              aria-label="Loading"
            />
          )}
        </form>

        {/* Suggestions */}
        {q.trim().length >= 2 && (
          <div className="max-h-[45vh] overflow-y-auto border-t border-[var(--border)]">
            {suggestions.length > 0 ? (
              <ul>
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => goToProduct(s.slug)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-start transition-colors hover:bg-[var(--surface-muted)]"
                    >
                      {/* Thumbnail is part of the suggestion, per spec */}
                      <span className="h-11 w-11 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)]">
                        {s.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={s.thumbnail}
                            alt=""
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="cs-clamp-1 text-sm font-medium">
                          {s.title}
                        </span>
                        {s.categoryName && (
                          <span className="cs-clamp-1 text-xs text-[var(--text-faint)]">
                            {s.categoryName}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
                <li className="border-t border-[var(--border)]">
                  <button
                    type="button"
                    onClick={goToListing}
                    className="w-full px-4 py-2.5 text-center text-sm font-semibold text-primary-600 transition-colors hover:bg-[var(--surface-muted)] dark:text-primary-300"
                  >
                    {t("search.viewAll")} →
                  </button>
                </li>
              </ul>
            ) : (
              !loading && (
                <button
                  type="button"
                  onClick={goToListing}
                  className="w-full px-4 py-4 text-center text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  {t("search.noResults")}
                </button>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
