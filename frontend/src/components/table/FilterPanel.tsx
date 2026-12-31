"use client";

import type { MessageKey, Translate } from "@/lib/i18n";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { DateRangeInputs } from "./DateRangeInputs";
import { matchOption, matchPasted, pastedCells } from "@/lib/option-match";
import { notify } from "@/lib/notify";

/** Most values one filter may hold after a paste; the API refuses longer lists. */
const PASTE_MAX = 100;

/** Options carrying a `group` render under that heading; the rest stay flat, first. */
function groupOptions<O extends { group?: string }>(
  opts: O[],
): Array<O | { label: string; options: O[] }> {
  if (!opts.some((o) => o.group)) return opts;
  const out: Array<O | { label: string; options: O[] }> = opts.filter((o) => !o.group);
  const groups = new Map<string, O[]>();
  for (const o of opts) {
    if (o.group) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
  }
  for (const [label, options] of groups) out.push({ label, options });
  return out;
}
import { XIcon } from "./icons";
import { DATE_PRESETS, type DatePreset, type FilterDef, type TableState } from "./types";

/**
 * The filter popover.
 *
 * ONE panel handles every field type a list page can need — search box,
 * searchable select, multiselect, yes/no, and the date control with presets and
 * a custom range. A page declares `FilterDef[]`; it never renders an input.
 *
 * Ten filters is an expected number here, not an edge case, so the panel
 * scrolls internally and the footer (Clear / Apply) stays pinned. A dialog
 * whose primary button scrolls out of reach is one people learn to distrust.
 */

interface Props {
  open: boolean;
  onClose: () => void;
  filters: FilterDef[];
  state: TableState;
  onApply: (
    values: Record<string, string | string[] | undefined>,
    date: { preset: DatePreset; from?: string; to?: string },
  ) => void;
  onClear: () => void;
  showDate: boolean;
  t: Translate;
  /** Fields only, laid out in the page; every change is applied at once. */
  inline?: boolean;
}

export function FilterPanel({
  open,
  onClose,
  filters,
  state,
  onApply,
  onClear,
  showDate,
  t,
  inline,
}: Props) {
  // Draft state: edits are local until Apply. Filtering live on every keystroke
  // would fire a query per character and make "set five filters then look" —
  // the actual task — impossible to do without four wasted round trips.
  const [draft, setDraft] = React.useState(state.values);
  const [preset, setPreset] = React.useState<DatePreset>(state.datePreset);
  const [from, setFrom] = React.useState(state.dateFrom ?? "");
  const [to, setTo] = React.useState(state.dateTo ?? "");
  const [optionQuery, setOptionQuery] = React.useState<Record<string, string>>({});

  // Re-seed whenever the panel opens, so a cancelled edit is genuinely
  // discarded rather than lingering until remount.
  React.useEffect(() => {
    if (open) {
      setDraft(state.values);
      setPreset(state.datePreset);
      setFrom(state.dateFrom ?? "");
      setTo(state.dateTo ?? "");
      setOptionQuery({});
    }
  }, [open, state]);

  const applyRef = React.useRef<() => void>(() => {});
  applyRef.current = () => {
    onApply(draft, { preset, from: from || undefined, to: to || undefined });
    onClose();
  };

  const onApplyRef = React.useRef(onApply);
  onApplyRef.current = onApply;
  React.useEffect(() => {
    if (inline) onApplyRef.current(draft, { preset, from: from || undefined, to: to || undefined });
  }, [inline, draft, preset, from, to]);

  React.useEffect(() => {
    if (!open || inline) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      // Enter applies — unless a dropdown (react-select, or the async combobox
      // via its own stopPropagation) already consumed it to pick an option.
      // React 17+ forwards SyntheticEvent.preventDefault() to the native
      // event, and React's own delegated listener runs before this bubbles to
      // window, so `defaultPrevented` here reflects that.
      if (e.key === "Enter" && !e.defaultPrevented) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "TEXTAREA") return;
        e.preventDefault();
        applyRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, inline]);

  if (!open) return null;

  const set = (k: string, v: string | string[] | undefined): void =>
    setDraft((d) => ({ ...d, [k]: v }));

  // The date-type selector ("filter the window on Creation / Modified / …")
  // renders beside the date control, not as another row in the grid.
  const dateFieldFilter = filters.find((f) => f.key === "dateField");
  // A multi-pick spans the full grid row unless it opts into `halfWidth`.
  // `inlineCell` opts out of both: the field is laid out like a plain one.
  const isHalfWidth = (f: FilterDef): boolean =>
    (f.kind === "multiselect" || f.kind === "asyncmultiselect") &&
    !f.inlineCell &&
    !!f.halfWidth;
  const isFullRow = (f: FilterDef): boolean =>
    (f.kind === "multiselect" || f.kind === "asyncmultiselect") &&
    !f.inlineCell &&
    !f.halfWidth;

  // A halfWidth pair is pinned to column 1, so when an odd number of single
  // fields precede it the cell beside the last one would be left empty. Pull
  // the next plain single-column field up to fill that hole.
  const gridFilters = ((): FilterDef[] => {
    const rest = filters.filter((f) => f.key !== "dateField");
    const out: FilterDef[] = [];
    let col = 0; // 0 = next cell is column 1, 1 = column 2
    while (rest.length) {
      let f = rest.shift() as FilterDef;
      if (isFullRow(f)) {
        out.push(f);
        col = 0;
        continue;
      }
      if (isHalfWidth(f) && col === 1 && !(out.length && isHalfWidth(out[out.length - 1]))) {
        const j = rest.findIndex((x) => !isHalfWidth(x) && !isFullRow(x));
        if (j >= 0) {
          rest.unshift(f);
          f = rest.splice(j + 1, 1)[0];
        }
      }
      out.push(f);
      col = col === 0 ? 1 : 0;
    }
    return out;
  })();

  const toggleMulti = (k: string, v: string): void => {
    const cur = (draft[k] as string[] | undefined) ?? [];
    set(k, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
  };

  const field =
    "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm " +
    "focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]";

  return (
    <>
      {!inline && (
        <div
          className="fixed inset-0 z-[90] bg-black/30 backdrop-blur-[2px] cs-tbl-scrim"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div
        role={inline ? undefined : "dialog"}
        aria-modal={inline ? undefined : true}
        aria-label={t("table.filters")}
        // Stay in the space beside the desktop sidebar (--cs-shell-inset), never
        // under it.
        style={inline ? undefined : { insetInlineStart: "max(0.75rem, var(--cs-shell-inset, 0px))" }}
        className={cn(
          "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]",
          !inline &&
            "fixed inset-x-3 top-4 z-[91] mx-auto flex max-h-[calc(100dvh-2rem)] w-auto max-w-2xl flex-col overflow-hidden shadow-2xl cs-tbl-panel",
        )}
      >
        {!inline && (
        <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <h2 className="text-sm font-semibold">{t("table.filters")}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-body)] hover:bg-[var(--surface-muted)]"
            aria-label={t("common.close")}
          >
            ✕
          </button>
        </header>
        )}

        <div className={cn("grid gap-4 p-5 sm:grid-cols-2", !inline && "gap-y-2.5 overflow-y-auto py-4")}>
          {showDate && (
            <div className="sm:col-span-2">
              <div className={dateFieldFilter ? "grid gap-3 sm:grid-cols-2" : undefined}>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                    {t("table.dateRange")}
                  </label>
                  <Select
                    value={{ value: preset, label: t(`table.date.${preset}` as MessageKey) }}
                    onChange={(o) => o && setPreset(o.value as DatePreset)}
                    options={DATE_PRESETS.map((p) => ({
                      value: p,
                      label: t(`table.date.${p}` as MessageKey),
                    }))}
                    isSearchable
                    aria-label={t("table.dateRange")}
                  />
                </div>
                {dateFieldFilter && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                      {dateFieldFilter.label}
                    </label>
                    <Select
                      value={
                        (dateFieldFilter.options ?? []).find(
                          (o) =>
                            o.value ===
                            (draft[dateFieldFilter.key] ??
                              dateFieldFilter.options?.[0]?.value),
                        ) ?? null
                      }
                      onChange={(o) => set(dateFieldFilter.key, o?.value || undefined)}
                      options={dateFieldFilter.options ?? []}
                      isSearchable={false}
                      aria-label={dateFieldFilter.label}
                    />
                  </div>
                )}
              </div>
              {/* Custom reveals From/To (date-only unless the clock is ticked).
                  Custom Date is ONE field, ONE day — from and to are both set
                  to the picked date, so the existing whole-day window
                  resolution (see resolveDateWindow) does the rest. */}
              {preset === "custom_date" && (
                <div className="mt-2">
                  <DatePicker
                    mode="date"
                    value={from}
                    onChange={(v) => {
                      setFrom(v ?? "");
                      setTo(v ?? "");
                    }}
                    placeholder={t("table.exactDate")}
                    aria-label={t("table.exactDate")}
                  />
                </div>
              )}
              {preset === "custom" && (
                <DateRangeInputs from={from} to={to} onFrom={setFrom} onTo={setTo} t={t} />
              )}
            </div>
          )}

          {gridFilters.map((f, i) => {
            const opts = (f.options ?? []).filter((o) =>
              matchOption(o, optionQuery[f.key] ?? ""),
            );
            // The combobox shell (chips inside the field, type to filter, pick
            // to toggle) serves both the server-fed lists and `tagselect` —
            // a static multi-pick that must stay in its grid column, not span
            // the full row like the pill-box `multiselect`.
            const usesCombobox =
              f.kind === "asyncselect" ||
              f.kind === "asyncmultiselect" ||
              f.kind === "tagselect";
            const blockedBy =
              f.dependsOn && !draft[f.dependsOn] ? f.dependsOn : null;
            const fullMulti = isFullRow(f);
            // Pull the FIRST of a consecutive `halfWidth` run into column 1 so
            // its partner lands beside it — otherwise auto-flow puts it in
            // whichever column is free, splitting the pair across two rows when
            // an odd number of single-col fields precede it.
            const startsHalfPair =
              isHalfWidth(f) &&
              !(i > 0 && isHalfWidth(gridFilters[i - 1])) &&
              i + 1 < gridFilters.length &&
              isHalfWidth(gridFilters[i + 1]);
            return (
              <div
                key={f.key}
                className={cn(
                  fullMulti && "sm:col-span-2",
                  startsHalfPair && "sm:col-start-1",
                )}
              >
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                  {f.label}
                </label>

                {blockedBy && (
                  <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--text-body)]/70">
                    {t("table.pickFirst").replace(
                      "{field}",
                      filters.find((x) => x.key === blockedBy)?.label ?? blockedBy,
                    )}
                  </p>
                )}

                {!blockedBy && usesCombobox && (
                  <AsyncField
                    filter={f}
                    multi={
                      f.kind === "asyncmultiselect" || f.kind === "tagselect"
                    }
                    value={draft[f.key]}
                    onChange={(v) => set(f.key, v)}
                    draft={draft}
                    depValue={f.dependsOn ? draft[f.dependsOn] : undefined}
                    t={t}
                  />
                )}

                {!blockedBy && f.kind === "search" && (
                  <input
                    type="search"
                    className={field}
                    placeholder={f.placeholder}
                    value={(draft[f.key] as string) ?? ""}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                )}

                {!blockedBy && f.kind === "bool" && (
                  <Select
                    value={
                      draft[f.key] === undefined
                        ? null
                        : {
                            value: draft[f.key] as string,
                            label:
                              draft[f.key] === "true" ? t("common.yes") : t("common.no"),
                          }
                    }
                    onChange={(o) => set(f.key, o?.value || undefined)}
                    options={[
                      { value: "true", label: t("common.yes") },
                      { value: "false", label: t("common.no") },
                    ]}
                    placeholder={t("table.any")}
                    isClearable
                    isSearchable
                  />
                )}

                {!blockedBy && f.kind === "select" && (
                  // react-select is searchable by design (type to filter) —
                  // no separate search box needed above it, unlike the
                  // pill-based multiselect below.
                  <Select
                    value={
                      draft[f.key]
                        ? ((f.options ?? []).find((o) => o.value === draft[f.key]) ?? {
                            value: draft[f.key] as string,
                            label: draft[f.key] as string,
                          })
                        : null
                    }
                    onChange={(o) => set(f.key, o?.value || undefined)}
                    options={groupOptions(f.options ?? [])}
                    placeholder={f.placeholder ?? t("table.any")}
                    isClearable
                    isSearchable={f.searchable !== false}
                    filterOption={(o, input) => matchOption(o.data, input)}
                    noOptionsMessage={() => t("table.noOptions")}
                  />
                )}

                {!blockedBy && f.kind === "multiselect" && (
                  <>
                    {f.searchable && (f.options?.length ?? 0) > 8 && (
                      <input
                        type="search"
                        className={cn(field, "mb-2 h-9")}
                        placeholder={t("table.searchOptions")}
                        value={optionQuery[f.key] ?? ""}
                        onChange={(e) =>
                          setOptionQuery((s) => ({ ...s, [f.key]: e.target.value }))
                        }
                      />
                    )}
                    <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] p-2">
                      {opts.map((o) => {
                        const on =
                          ((draft[f.key] as string[] | undefined) ?? []).includes(
                            o.value,
                          );
                        return (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => toggleMulti(f.key, o.value)}
                            aria-pressed={on}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                              on
                                ? "border-primary-500 bg-primary-600 text-white"
                                : "border-[var(--border)] hover:bg-[var(--surface-muted)]",
                            )}
                          >
                            {o.icon}
                            {o.label}
                          </button>
                        );
                      })}
                      {opts.length === 0 && (
                        <span className="px-1 text-xs text-[var(--text-body)]/70">
                          {t("table.noOptions")}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {!inline && (
        <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3">
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              onClear();
              onClose();
            }}
          >
            <XIcon />
            {t("table.clearAll")}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                onApply(draft, { preset, from: from || undefined, to: to || undefined });
                onClose();
              }}
            >
              {t("table.apply")}
            </Button>
          </div>
        </footer>
        )}
      </div>
    </>
  );
}

/**
 * A filter whose options come from the SERVER as you type — the catalogue
 * (products, SKUs, marketers) is far too large to preload.
 *
 * Behaves like a real combobox. The menu:
 *   - opens only on focus/typing, never sits open;
 *   - is rendered in a PORTAL with `position: fixed`, anchored to the input, so
 *     the panel's own `overflow-y-auto` cannot clip it and it always floats
 *     above every field;
 *   - is height-capped (~240px, internal scroll) and flips above the input
 *     when there is no room below;
 *   - closes on Escape, an outside click, or — single-value filters — a pick.
 * Nothing is fetched until it opens. Debounced 250ms; picked labels are
 * remembered so the chips still read right after the panel is reopened.
 */
/**
 * The type-to-filter combobox — chips in the field, type to narrow, pick to
 * toggle. Serves both the server-fed async lists (`loadOptions`) and static
 * multi-picks (`tagselect`). Exported so the Reports filter popup can reuse the
 * exact same control without depending on the whole `FilterPanel`.
 */
export function AsyncField({
  filter,
  multi,
  value,
  onChange,
  draft,
  depValue,
  t,
}: {
  filter: FilterDef;
  multi: boolean;
  value: string | string[] | undefined;
  onChange: (v: string | string[] | undefined) => void;
  draft: Record<string, string | string[] | undefined>;
  depValue: string | string[] | undefined;
  t: Translate;
}) {
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<
    { value: string; label: string; group?: string }[]
  >([]);
  const [loading, setLoading] = React.useState(false);
  const [pasting, setPasting] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [menuStyle, setMenuStyle] = React.useState<React.CSSProperties>({});
  // value → label, accumulated from every result set we've seen this session.
  // Static-option filters (no `loadOptions`) seed it up front so chips read
  // right on first open, before the menu has ever been shown.
  const labels = React.useRef<Map<string, string>>(new Map());
  if (!filter.loadOptions) {
    for (const o of filter.options ?? []) {
      if (!labels.current.has(o.value)) labels.current.set(o.value, o.label);
    }
  }
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);

  const selected = React.useMemo(
    () => (multi ? ((value as string[]) ?? []) : value ? [value as string] : []),
    [multi, value],
  );

  const draftRef = React.useRef(draft);
  draftRef.current = draft;
  const selectedRef = React.useRef(selected);
  selectedRef.current = selected;

  // Static options: filter the page-supplied list client-side, no round trip.
  // (Same combobox shell as the async case — chips in the field, type to
  // narrow, pick to toggle.)
  React.useEffect(() => {
    if (!open || filter.loadOptions) return;
    setResults((filter.options ?? []).filter((o) => matchOption(o, query)));
    setLoading(false);
  }, [query, filter, open]);

  // Fetch only while the menu is open. `depValue` in the deps so a dependent
  // list (City) refetches when its parent (Country) changes in the draft.
  React.useEffect(() => {
    if (!open || !filter.loadOptions) return;
    let cancelled = false;
    setLoading(true);
    const id = setTimeout(() => {
      filter
        .loadOptions!(query.trim(), { draft: draftRef.current })
        .then((opts) => {
          if (cancelled) return;
          for (const o of opts) labels.current.set(o.value, o.label);
          setResults(opts);
        })
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setLoading(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [query, filter, depValue, open]);

  // Anchor the portalled menu to the input, in viewport coords. Re-run on any
  // scroll (capture phase catches the panel body) or resize so it tracks.
  const place = React.useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const flipUp = below < 200 && above > below;
    const maxHeight = Math.max(120, Math.min(240, flipUp ? above : below));
    setMenuStyle({
      position: "fixed",
      left: Math.round(r.left),
      width: Math.round(r.width),
      maxHeight,
      zIndex: 9999,
      ...(flipUp
        ? { bottom: Math.round(window.innerHeight - r.top + 4) }
        : { top: Math.round(r.bottom + 4) }),
    });
  }, []);

  React.useLayoutEffect(() => {
    if (!open) return;
    place();
    // Focusing an input inside the scrollable panel makes the browser scroll it
    // into view AFTER this effect; re-measure over the next few frames so the
    // menu lands under the input's final resting place, not its pre-scroll one.
    let raf = 0;
    let n = 0;
    const tick = () => {
      place();
      if (++n < 6) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const on = () => place();
    window.addEventListener("scroll", on, true);
    window.addEventListener("resize", on);
    const ro =
      wrapRef.current && "ResizeObserver" in window
        ? new ResizeObserver(() => place())
        : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on, true);
      window.removeEventListener("resize", on);
      ro?.disconnect();
    };
  }, [open, place, results.length, loading]);

  // Close on a click outside BOTH the field and the (portalled) menu.
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      const n = e.target as Node;
      if (wrapRef.current?.contains(n) || menuRef.current?.contains(n)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const labelFor = (v: string): string =>
    labels.current.get(v) ?? filter.resolveLabel?.(v) ?? v;

  // Chips are tight on space — hard-cap the text and let the tooltip carry the
  // rest.
  const clip = (s: string, n: number): string =>
    s.length > n ? `${s.slice(0, n)}…` : s;

  const toggle = (v: string): void => {
    if (multi) {
      const cur = (value as string[]) ?? [];
      const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      onChange(next.length ? next : undefined);
    } else {
      onChange(value === v ? undefined : v);
      setOpen(false);
      setQuery("");
    }
  };

  // Free-entry: turn typed / pasted text into chips (split on whitespace,
  // commas, semicolons). Duplicates are ignored.
  const commitText = (text: string): void => {
    const tokens = text.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length === 0) return;
    const cur = (value as string[]) ?? [];
    const next = [...cur];
    for (const tk of tokens) if (!next.includes(tk)) next.push(tk);
    onChange(next.length ? next : undefined);
    setQuery("");
  };

  // Cells copied from a sheet: look each one up and select what it names.
  const pasteCells = async (cells: string[]): Promise<void> => {
    setPasting(true);
    try {
      const found: string[][] = new Array(cells.length);
      let next = 0;
      const worker = async (): Promise<void> => {
        while (next < cells.length) {
          const i = next++;
          const opts = filter.loadOptions
            ? await filter.loadOptions(cells[i].replace(/^#(?=\d+$)/, ""), { draft: draftRef.current })
            : (filter.options ?? []);
          found[i] = matchPasted(opts, cells[i]).map((o) => {
            labels.current.set(o.value, o.label);
            return o.value;
          });
        }
      };
      // Five lookups at a time, so a long column does not flood the API.
      await Promise.all(Array.from({ length: 5 }, worker));

      const all = [...new Set([...selectedRef.current, ...found.flat()])];
      if (all.length) onChange(all.slice(0, PASTE_MAX));
      const missing = cells.filter((_, i) => found[i].length === 0);
      if (missing.length) {
        const more = missing.length > 5 ? "…" : "";
        notify.warning(
          t("table.pasteMissing", {
            n: missing.length,
            list: missing.slice(0, 5).join(", ") + more,
          }),
        );
      }
      if (all.length > PASTE_MAX) notify.warning(t("table.pasteMax", { n: PASTE_MAX }));
    } catch {
      notify.error(t("table.pasteFailed"));
    } finally {
      setPasting(false);
    }
  };

  const menu =
    open &&
    !(filter.freeEntry && !(filter.options ?? []).length) &&
    createPortal(
      <div
        ref={menuRef}
        id={`${filter.key}-listbox`}
        role="listbox"
        style={menuStyle}
        // A plain scrollable block — NOT `flex flex-col`. A flex column whose
        // rows carry `overflow:hidden` (via `truncate`) lets the browser
        // squash each row below its line height, which is what turned every
        // option into an unreadable 3px sliver.
        className="block overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 text-[var(--text-heading)] shadow-2xl"
      >
        {(loading || pasting) && (
          <span className="block px-2 py-2 text-xs text-[var(--text-body)]">
            {t("common.loading")}
          </span>
        )}
        {!loading &&
          !pasting &&
          results.map((o, i) => {
            const on = selected.includes(o.value);
            return (
              <React.Fragment key={o.value}>
              {/* Heading above the first option of each `group`. */}
              {o.group && o.group !== results[i - 1]?.group && (
                <span
                  role="presentation"
                  className="block px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                >
                  {o.group}
                </span>
              )}
              <button
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => toggle(o.value)}
                title={o.label}
                className={cn(
                  // Fixed row height + its own line-height so a glyph is never
                  // clipped; one line, ellipsis at the menu width, never wraps.
                  "block h-9 w-full truncate rounded px-2 text-start text-sm leading-9 transition-colors",
                  on
                    ? "bg-primary-600 text-white"
                    : "text-[var(--text-heading)] hover:bg-[var(--surface-muted)]",
                )}
              >
                {o.label}
              </button>
              </React.Fragment>
            );
          })}
        {!loading && !pasting && results.length === 0 && (
          <span className="block px-2 py-2 text-xs text-[var(--text-body)]">
            {t("table.noOptions")}
          </span>
        )}
      </div>,
      document.body,
    );

  return (
    <div ref={wrapRef}>
      {/* One control that LOOKS like the input: selected chips sit inside it,
          at the start, followed by the text field that grows to fill the row.
          The field label already says "SKU", so the placeholder only appears
          while nothing is picked — no point repeating the label. */}
      <div
        onMouseDown={(e) => {
          // Clicking the padding (not a chip) focuses the input without
          // stealing the chip's own click.
          if (e.target === e.currentTarget) {
            e.preventDefault();
            inputRef.current?.focus();
            setOpen(true);
          }
        }}
        className={cn(
          "flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border px-2 py-1 text-sm",
          "bg-[var(--surface)] transition-colors",
          open
            ? "border-primary-400 ring-2 ring-[var(--ring)]"
            : "border-[var(--border)]",
        )}
      >
        {selected.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => toggle(v)}
            title={labelFor(v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary-500 bg-primary-600 px-2.5 py-0.5 text-xs text-white"
          >
            {clip(labelFor(v), 15)}
            <span aria-hidden="true">✕</span>
          </button>
        ))}

        <input
          ref={inputRef}
          type="search"
          className="min-w-[6rem] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
          placeholder={
            selected.length > 0
              ? ""
              : (filter.placeholder ?? t("table.searchOptions"))
          }
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (filter.freeEntry) {
              e.preventDefault();
              commitText(text);
              return;
            }
            // One cell stays a normal paste into the search box.
            const cells = multi ? pastedCells(text) : [];
            if (cells.length < 2) return;
            e.preventDefault();
            if (!pasting) void pasteCells(cells);
          }}
          onBlur={() => {
            if (filter.freeEntry && query.trim()) commitText(query);
          }}
          onKeyDown={(e) => {
            if (
              filter.freeEntry &&
              query.trim() &&
              (e.key === "Enter" || e.key === " " || e.key === "," || e.key === "Tab")
            ) {
              if (e.key !== "Tab") e.preventDefault();
              commitText(query);
              return;
            }
            // First Escape closes just the menu — don't let it bubble to the
            // panel's own Escape-to-close handler.
            if (e.key === "Escape" && open) {
              e.stopPropagation();
              setOpen(false);
            }
            // Backspace on an empty query pops the last chip — the expected
            // way to undo a pick without reaching for the mouse.
            if (e.key === "Backspace" && query === "" && selected.length > 0) {
              e.preventDefault();
              toggle(selected[selected.length - 1]);
            }
          }}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${filter.key}-listbox`}
        />
      </div>

      {menu}
    </div>
  );
}
