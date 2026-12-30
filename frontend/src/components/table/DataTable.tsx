"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { useI18n, type Translate } from "@/lib/i18n";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { FilterPanel } from "./FilterPanel";
import { ExportDialog, type ExportColumnOption } from "./ExportDialog";
import { Pagination } from "./Pagination";
import { useTableState } from "./useTableState";
import { useIsMobile } from "./useIsMobile";
import { MobileCardList } from "./MobileCardList";
import { MobileActionBar } from "./MobileActionBar";
import { RowActionGroup } from "./RowActionGroup";
import { SearchSheet } from "./SearchSheet";
import { EmptyState } from "./EmptyState";
import { XIcon, CaretUpIcon, CaretDownIcon, SearchGlyph, PlusGlyph } from "./icons";
import type { ExportJob } from "@/lib/api/exports";
import { NewArrivalsBadge } from "@/components/shell/NewArrivalsBadge";
import type { SignalSection } from "@/lib/api/signals";
import { useRowsViewport } from "@/lib/useRowsViewport";
import type {
  BulkAction,
  Column,
  DatePreset,
  FilterDef,
  HeaderAction,
  RowAction,
  TablePage,
  TableState,
} from "./types";

/**
 * THE table.
 *
 * Every list screen in the dashboard is this component plus a column array.
 * "All Products" and "All Users" are not similar-looking tables built twice —
 * they are one table rendered twice, which is why a fix to selection, or to
 * pagination, or to the export flow lands everywhere at once instead of in the
 * one page someone remembered to update.
 *
 * A page supplies: title, header buttons, columns, filters, row actions, bulk
 * actions, and a loader. It supplies no layout, no state, and no markup.
 */

/** Mobile header square buttons — outline for search, filled for the primary. */
const MOBILE_SQUARE =
  "inline-flex h-9 w-9 items-center justify-center rounded-[6px] border transition-colors active:bg-[var(--surface-muted)] [&_svg]:!h-[18px] [&_svg]:!w-[18px]";
const MOBILE_SQUARE_PRIMARY =
  "border-primary-600 bg-primary-600 text-white active:bg-primary-700";

export interface DataTableProps<Row> {
  title: string;
  /**
   * Export kind — must match a key in the server's column registry.
   *
   * OPTIONAL, and omitting it hides the Export button entirely. A table whose
   * kind the server does not know would render a button that opens a dialog
   * that fails — worse than no button. Configuration tables (Profile Fees) have
   * no export because a twenty-row price list is read on screen, not in Excel.
   */
  exportKind?: string;
  /**
   * Sections whose export needs filters the shared export args cannot carry
   * (Orders: ~12 filters + sidebar views) pass this. It maps the live table
   * state to that section's own start-export mutation args, and its presence
   * routes <ExportDialog> to the dedicated mutation. Requires `exportKind`.
   */
  exportArgs?: (state: TableState) => Record<string, unknown>;
  /** With `exportArgs`: the section own start/poll pair (default: Orders). */
  exportApi?: {
    start: (args: Record<string, unknown>) => Promise<ExportJob>;
    poll: (id: string) => Promise<ExportJob>;
  };
  /** Lets the export dialog offer a remembered "Customize columns" picker. */
  exportColumns?: ExportColumnOption[];
  /**
   * Fixed filter values the page injects into its own `load` (not part of the
   * table's filter panel) that the export must carry too — e.g. the wallet
   * page's `?userId=`, without which staff export their OWN wallet instead of
   * the merchant on screen. Merged over `state.values` for the export only.
   */
  exportExtra?: Record<string, string>;
  /**
   * Extra buttons on the filter/export toolbar (e.g. the wallet's "Print"),
   * shown beside Export. Unlike `headerActions` they stay visible when
   * `hideHeader` is set.
   */
  toolbarActions?: HeaderAction[];
  /** Own controls on the filter row: right after "Filters", and at its end. */
  toolbarStart?: React.ReactNode;
  /** A function gets the ticked row ids, for a control that acts on them. */
  toolbarEnd?: React.ReactNode | ((selectedIds: string[]) => React.ReactNode);
  columns: Array<Column<Row>>;
  filters: FilterDef[];
  headerActions?: HeaderAction[];
  rowActions?: Array<RowAction<Row>>;
  bulkActions?: Array<BulkAction<Row>>;
  /** Show row checkboxes even with no bulk actions — ticked rows narrow the export. */
  selectable?: boolean;
  /** Stable identity for selection. Never the array index. */
  rowKey: (row: Row) => string;
  /** Called with the current table state; returns one page. */
  load: (query: URLSearchParams) => Promise<TablePage<Row>>;
  /** Hide the date control for entities with no timestamp (countries, lanes). */
  showDate?: boolean;
  /**
   * The date window this table lands on before the user picks one. Omitted →
   * the shared default (`all`). Orders passes `"this_month"` so the queue opens
   * on the current month. It is treated as the table's baseline: an untouched
   * URL and "Clear all" both resolve to it, and it shows no active date chip.
   *
   * ▲ A non-`all` default means the list is EMPTY on the 1st of a month until
   *   the user widens the range — acceptable here because the date control is
   *   always visible and the preset is labelled, not hidden.
   */
  defaultDatePreset?: DatePreset;
  /** Column sorted (descending) until the user picks another. */
  defaultSort?: string;
  /**
   * Suppress the `<h1>` + count row. For pages that carry their own heading
   * above the table (the Wallet page's card strip is its heading).
   */
  hideHeader?: boolean;
  /**
   * A footer row (`<tfoot>`) built from the rows currently on screen. Returns a
   * node per column key; columns it omits render empty. Omit the prop for no
   * footer (the legacy `payableTotal` footer below is unaffected). `false` = no
   * `<tfoot>` at all, the legacy one included.
   */
  footer?: false | ((rows: Row[]) => Partial<Record<string, React.ReactNode>>);
  /**
   * Let a footer cell borrow the empty cells to its right: `{ product: 4 }`
   * makes the Product footer cell span itself + the next 3 columns, so a wide
   * run of totals widgets sits on one row instead of wrapping inside a narrow
   * column. A column that has its OWN footer content is never swallowed — the
   * span stops in front of it.
   */
  footerSpan?: Record<string, number>;
  /**
   * Show only this many rows at once and scroll the rest INSIDE the table
   * (header pinned to the top, `footer` pinned to the bottom). Pagination is
   * untouched — this caps the height, not the page size. Omit for the normal
   * full-height table.
   */
  visibleRows?: number;
  /** Headers and cells never wrap; only a cell's own stacked lines break. */
  singleLine?: boolean;
  /**
   * Show the dismissible "N new" pill beside the heading, for this section.
   *
   * A prop and not something the table derives from the route: `/users` and
   * `/users?group=finance` are the same page and the same counter, `/archive`
   * has no counter at all, and guessing from the URL would make adding a
   * counter to a new page a matter of remembering to update a lookup table
   * somewhere else. Three pages opt in explicitly.
   *
   * Renders nothing when the viewer has no counter for the section, or when
   * there is nothing new — see NewArrivalsBadge.
   */
  signalSection?: SignalSection;
  emptyHint?: string;
  /**
   * Bump to refetch — how a page tells the table "a mutation succeeded".
   *
   * A number rather than a callback ref: the reload must go through the SAME
   * effect as every other load, so a post-save refresh cannot drift from a
   * filter change and end up with different error handling or a stale
   * selection.
   */
  refreshKey?: number;
}

export function DataTable<Row>({
  title,
  exportKind,
  exportArgs,
  exportApi,
  exportColumns,
  exportExtra,
  toolbarActions = [],
  toolbarStart,
  toolbarEnd,
  columns,
  filters,
  headerActions = [],
  rowActions = [],
  bulkActions = [],
  selectable = false,
  rowKey,
  load,
  showDate = true,
  defaultDatePreset,
  defaultSort,
  hideHeader = false,
  footer,
  footerSpan,
  visibleRows,
  singleLine = false,
  signalSection,
  emptyHint,
  refreshKey = 0,
}: DataTableProps<Row>) {
  const { t } = useI18n();
  const user = useDashboardUser();
  const permissions = React.useMemo(() => user?.permissions ?? [], [user]);
  const table = useTableState(filters, defaultDatePreset, defaultSort);
  const { state } = table;

  const [page, setPage] = React.useState<TablePage<Row> | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  // Stable identity: <ExportDialog> resets itself whenever `state` changes, so
  // a fresh object per render would wipe an in-flight export.
  const exportExtraKey = exportExtra ? JSON.stringify(exportExtra) : "";
  const exportState = React.useMemo(
    () =>
      exportExtraKey
        ? {
            ...state,
            values: {
              ...state.values,
              ...(JSON.parse(exportExtraKey) as Record<string, string>),
            },
          }
        : state,
    [state, exportExtraKey],
  );
  const [searchOpen, setSearchOpen] = React.useState(false);
  const isMobile = useIsMobile();

  const has = React.useCallback(
    (p?: string) => !p || permissions.includes(p),
    [permissions],
  );

  const visibleRowActions = rowActions.filter((a) => has(a.permission));
  const visibleBulkActions = bulkActions.filter((a) => has(a.permission));
  const visibleHeaderActions = headerActions.filter((a) => has(a.permission));
  const visibleToolbarActions = toolbarActions.filter((a) => has(a.permission));

  // Serialise state once; both the loader and the effect key read this exact
  // string, so a load can never be triggered by a change the query did not see.
  const query = React.useMemo(() => {
    const p = new URLSearchParams();
    p.set("page", String(state.page));
    p.set("perPage", String(state.perPage));
    if (state.sort) p.set("sort", state.sort);
    p.set("dir", state.dir);
    p.set("date", state.datePreset);
    if (state.dateFrom) p.set("from", state.dateFrom);
    if (state.dateTo) p.set("to", state.dateTo);
    for (const [k, v] of Object.entries(state.values)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
      else if (v !== "") p.set(k, v);
    }
    return p;
  }, [state]);

  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    load(new URLSearchParams(query.toString()))
      .then((res) => {
        if (!alive) return;
        setPage(res);
        // Selection is per page of RESULTS. Keeping ticks across a filter
        // change would let a bulk delete act on rows the user can no longer
        // see — the single most dangerous thing a table like this can do.
        setSelected(new Set());
        // The server clamped an out-of-range page to 1; rewrite the URL so a
        // reload doesn't reproduce the surprise.
        if (res.pageInfo.clamped) table.setPage(1);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : t("table.loadFailed"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // `table` is intentionally omitted: it is rebuilt every render and would
    // loop. `query` is the complete description of what to fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, load, refreshKey]);

  const rows = page?.rows ?? [];
  // Height cap for `visibleRows` — re-measured whenever the page's rows change.
  const viewport = useRowsViewport(
    visibleRows ?? Number.MAX_SAFE_INTEGER,
    `${rows.length}|${loading}|${Boolean(footer)}`,
  );
  const allTicked = rows.length > 0 && rows.every((r) => selected.has(rowKey(r)));
  const someTicked = selected.size > 0;

  const toggleAll = (): void =>
    setSelected(allTicked ? new Set() : new Set(rows.map(rowKey)));

  const toggleOne = (k: string): void =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const selectedRows = rows.filter((r) => selected.has(rowKey(r)));
  const endNode = typeof toolbarEnd === "function" ? toolbarEnd([...selected]) : toolbarEnd;

  // Chips for what is currently narrowing the list, each individually
  // removable. Ten filters deep, "why is this list empty" must be answerable
  // by looking at the screen, not by reopening the panel and reading it back.
  const chips = filters
    .map((f) => {
      const v = state.values[f.key];
      if (v === undefined || (Array.isArray(v) && v.length === 0)) return null;
      const lbl = (x: string): string => {
        const full =
          f.options?.find((o) => o.value === x)?.label ??
          f.resolveLabel?.(x) ??
          x;
        return full.length > 15 ? `${full.slice(0, 15)}…` : full;
      };
      const label = Array.isArray(v) ? v.map(lbl).join(", ") : lbl(v);
      return { key: f.key, text: `${f.label}: ${label}` };
    })
    .filter((c): c is { key: string; text: string } => c !== null);

  // The empty state offers the page's primary action when the table is truly
  // empty (not merely filtered). Only an in-app action qualifies: an external
  // link like "Marketplace" is not "create the first one".
  const createAction = visibleHeaderActions.find((a) => a.onSelect);

  // Same pick rule as MobileActionBar: the action marked "primary", else the
  // first. Keeps the header square and the raised bar button in agreement.
  const mobilePrimary =
    visibleHeaderActions.find((a) => a.variant === "primary") ??
    visibleHeaderActions[0];

  const showActionColumn = visibleRowActions.length > 0;
  // Ticking rows also drives "export exactly these", so anyone who can export
  // gets the checkboxes even when they hold no bulk action (e.g. a supervisor
  // without archive rights).
  const canExportSelected = Boolean(exportKind) && has("exports.create");
  const showCheckbox =
    visibleBulkActions.length > 0 || selectable || canExportSelected;
  const colCount =
    columns.length + (showActionColumn ? 1 : 0) + (showCheckbox ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* ── Header row ── */}
      {!hideHeader && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* `items-center`, not `items-baseline`: the arrivals pill is a button
            with its own padding and border, and aligning a bordered control to
            a text baseline sits it visibly low next to the count chip. The
            heading and the chip are still optically aligned because they are
            the same line-height. `min-w-0` + `flex-wrap` so a long title plus
            two chips wraps instead of pushing the header buttons off a narrow
            screen. */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight">{title}</h1>
          <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-body)]">
            {loading && !page ? "…" : (page?.pageInfo.total ?? 0)}
          </span>
          {signalSection && <NewArrivalsBadge section={signalSection} />}
        </div>
        {/* Mobile only: two square icon buttons at the end of the title row —
            search (opens the search sheet) and the page's primary action.
            The primary ALSO stays in the bottom bar's raised centre; any
            other header actions (Marketplace, Bulk import…) live in the bar
            only. Desktop is untouched: this group is `min-[728px]:hidden`. */}
        {isMobile && (
          <div className="flex shrink-0 items-center gap-2 min-[728px]:hidden">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t("table.search")}
              title={t("table.search")}
              className={cn(
                MOBILE_SQUARE,
                "border-success bg-success text-white active:brightness-90",
                Boolean(state.values.search) && "ring-2 ring-success/40",
              )}
            >
              <SearchGlyph />
            </button>
            {mobilePrimary &&
              (mobilePrimary.href ? (
                <Link
                  href={mobilePrimary.href}
                  aria-label={mobilePrimary.label}
                  title={mobilePrimary.label}
                  className={cn(MOBILE_SQUARE, MOBILE_SQUARE_PRIMARY)}
                >
                  {mobilePrimary.icon ?? <PlusGlyph />}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={mobilePrimary.onSelect}
                  aria-label={mobilePrimary.label}
                  title={mobilePrimary.label}
                  className={cn(MOBILE_SQUARE, MOBILE_SQUARE_PRIMARY)}
                >
                  {mobilePrimary.icon ?? <PlusGlyph />}
                </button>
              ))}
          </div>
        )}
        {/* Header buttons exist on desktop only — on mobile they become the
            raised centre action(s) of the bottom bar. */}
        <div className="hidden flex-wrap gap-2 min-[728px]:flex">
          {visibleHeaderActions.map((a) =>
            a.href ? (
              <Link
                key={a.key}
                href={a.href}
                className={cn(
                  "inline-flex h-9 items-center justify-center gap-2 rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
                  a.variant === "outline"
                    ? "border border-[var(--border)] hover:bg-[var(--surface-muted)]"
                    : a.variant === "ghost"
                      ? "hover:bg-[var(--surface-muted)]"
                      : a.variant === "accent"
                        ? "bg-accent-400 text-primary-950 hover:bg-accent-300"
                        : a.variant === "danger"
                          ? "bg-danger text-white hover:brightness-110"
                          : "bg-primary-600 text-white hover:bg-primary-500",
                )}
              >
                {a.icon}
                {a.label}
              </Link>
            ) : (
              <Button
                key={a.key}
                size="sm"
                variant={a.variant ?? "primary"}
                onClick={a.onSelect}
              >
                {a.icon}
                {a.label}
              </Button>
            ),
          )}
        </div>
      </div>
      )}

      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
        {/* ── Row 1: filter / chips / bulk / export ──
            Hidden on mobile: filter, search and export all move to the bottom
            bar. Bulk actions are the exception and get their own strip below,
            because a selection you cannot act on is a dead end. */}
        <div className="hidden flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-3 min-[728px]:flex">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setFilterOpen(true)}
            aria-expanded={filterOpen}
          >
            <FilterIcon />
            {t("table.filters")}
            {table.activeCount > 0 && (
              <span className="ms-1 rounded-full bg-primary-600 px-1.5 text-[10px] font-bold text-white">
                {table.activeCount}
              </span>
            )}
          </Button>

          {toolbarStart}

          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => table.clearFilter(c.key)}
                className="inline-flex max-w-[16rem] items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs hover:border-danger hover:text-danger"
                title={t("table.removeFilter")}
              >
                <span className="truncate">{c.text}</span>
                <span aria-hidden="true">✕</span>
              </button>
            ))}
            {table.activeCount > 0 && (
              <button
                type="button"
                onClick={table.clearAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline"
              >
                <XIcon />
                {t("table.clearAll")}
              </button>
            )}
          </div>

          {someTicked && visibleBulkActions.length > 0 && (
            <BulkMenu
              actions={visibleBulkActions}
              rows={selectedRows}
              count={selected.size}
              t={t}
            />
          )}

          {visibleToolbarActions.map((a) => (
            <span key={a.key} className="relative inline-flex">
              <Button size="sm" variant={a.variant ?? "outline"} onClick={a.onSelect}>
                {a.icon}
                {a.label}
              </Button>
              {a.badge ? <ActionBadge count={a.badge} /> : null}
            </span>
          ))}

          {exportKind && (
            <Button size="sm" variant="outline" onClick={() => setExportOpen(true)}>
              <ExportIcon />
              {t("table.export")}
            </Button>
          )}

          {endNode}
        </div>

        {/* The row above is desktop only; these controls have no other home on a phone. */}
        {(toolbarStart || toolbarEnd) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3 min-[728px]:hidden">
            <div className="flex flex-wrap items-center gap-2">{toolbarStart}</div>
            <div className="flex flex-wrap items-center gap-2">{endNode}</div>
          </div>
        )}

        {/* Mobile-only bulk strip: selection lives at the top, as specified. */}
        {isMobile && someTicked && visibleBulkActions.length > 0 && (
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2 min-[728px]:hidden">
            <BulkMenu
              actions={visibleBulkActions}
              rows={selectedRows}
              count={selected.size}
              t={t}
              align="start"
            />
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="text-xs text-[var(--text-body)] underline-offset-2 active:underline"
            >
              {t("table.clearAll")}
            </button>
          </div>
        )}

        {/* Active-filter chips stay visible on mobile — "why is this list
            empty" must be answerable without opening a sheet. */}
        {isMobile && chips.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] px-3 py-2 min-[728px]:hidden">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => table.clearFilter(c.key)}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs active:border-danger active:text-danger"
              >
                <span className="truncate">{c.text}</span>
                <span aria-hidden="true">✕</span>
              </button>
            ))}
          </div>
        )}

        {/* ── Row 2: the table (cards on mobile) ── */}
        {isMobile ? (
          <>
            {loading && (
              <div className="flex flex-col gap-2.5 p-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={`msk-${i}`}
                    className="h-28 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]"
                  />
                ))}
              </div>
            )}
            {!loading && error && (
              <div className="px-4 py-10 text-center">
                <p className="text-sm text-danger">{error}</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => table.setPage(state.page)}
                >
                  {t("common.retry")}
                </Button>
              </div>
            )}
            {!loading && !error && rows.length === 0 && (
              <EmptyState
                filtered={table.activeCount > 0}
                onClear={table.clearAll}
                onCreate={createAction?.onSelect}
                createLabel={createAction?.label}
                t={t}
              />
            )}
            {!loading && !error && rows.length > 0 && (
              <MobileCardList
                rows={rows}
                columns={columns}
                rowKey={rowKey}
                actions={visibleRowActions}
                selectable={showCheckbox}
                selected={selected}
                onToggle={toggleOne}
                onToggleAll={toggleAll}
                t={t}
              />
            )}
          </>
        ) : (
        <div
          ref={viewport.boxRef}
          style={viewport.style}
          className={cn(
            visibleRows
              ? "overflow-auto [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-[var(--surface-muted)] [&_tfoot_td]:sticky [&_tfoot_td]:bottom-0 [&_tfoot_td]:z-10 [&_tfoot_td]:bg-[var(--surface-muted)] [&_tfoot_td]:border-t [&_tfoot_td]:border-[var(--border)]"
              : "overflow-x-auto",
          )}
        >
          <table className={cn("w-full border-collapse text-sm", singleLine && "whitespace-nowrap")}>
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60">
                {showCheckbox && (
                  <th scope="col" className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allTicked}
                      // Some-but-not-all reads as a dash, not as "none". Without
                      // it, ticking three of twenty looks identical to ticking
                      // nothing at the header.
                      ref={(el) => {
                        if (el) el.indeterminate = someTicked && !allTicked;
                      }}
                      onChange={toggleAll}
                      aria-label={t("table.selectAll")}
                      className="h-4 w-4 accent-[var(--color-primary)]"
                    />
                  </th>
                )}
                {columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    style={c.width ? { width: c.width } : undefined}
                    className={cn(
                      "px-3 py-2.5 text-xs font-semibold tracking-wide text-[var(--text-body)]",
                      c.align === "end"
                        ? "text-end"
                        : c.align === "center"
                          ? "text-center"
                          : "text-start",
                      c.secondary && "hidden md:table-cell",
                    )}
                  >
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => table.setSort(c.key)}
                        className="inline-flex items-center gap-1 hover:text-[var(--text)]"
                      >
                        {c.label}
                        <span aria-hidden="true" className="inline-flex flex-col justify-center -space-y-[4px]">
                          <CaretUpIcon
                            className={cn(
                              state.sort === c.key && state.dir === "asc"
                                ? "opacity-100 text-primary-600 drop-shadow-[0_0_3px_var(--color-primary)] dark:text-white dark:drop-shadow-[0_0_4px_rgba(255,255,255,0.85)]"
                                : "opacity-25",
                            )}
                          />
                          <CaretDownIcon
                            className={cn(
                              state.sort === c.key && state.dir === "desc"
                                ? "opacity-100 text-primary-600 drop-shadow-[0_0_3px_var(--color-primary)] dark:text-white dark:drop-shadow-[0_0_4px_rgba(255,255,255,0.85)]"
                                : "opacity-25",
                            )}
                          />
                        </span>
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                ))}
                {showActionColumn && (
                  <th scope="col" className="w-px px-3 py-2.5 text-end text-xs font-semibold tracking-wide text-[var(--text-body)]">
                    {t("table.actions")}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`sk-${i}`} className="border-b border-[var(--border)]">
                    <td colSpan={colCount} className="px-3 py-3">
                      <div className="h-4 w-full animate-pulse rounded bg-[var(--surface-muted)]" />
                    </td>
                  </tr>
                ))}

              {!loading && error && (
                <tr>
                  <td colSpan={colCount} className="px-3 py-10 text-center">
                    <p className="text-sm text-danger">{error}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={() => table.setPage(state.page)}
                    >
                      {t("common.retry")}
                    </Button>
                  </td>
                </tr>
              )}

              {!loading && !error && rows.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="p-0">
                    <EmptyState
                      filtered={table.activeCount > 0}
                      onClear={table.clearAll}
                      onCreate={createAction?.onSelect}
                      createLabel={createAction?.label}
                      t={t}
                    />
                  </td>
                </tr>
              )}

              {!loading &&
                !error &&
                rows.map((row) => {
                  const k = rowKey(row);
                  const on = selected.has(k);
                  return (
                    <tr
                      key={k}
                      className={cn(
                        "border-b border-[var(--border)] last:border-0 transition-colors",
                        on ? "bg-primary-500/5" : "hover:bg-[var(--surface-muted)]/50",
                      )}
                    >
                      {showCheckbox && (
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => toggleOne(k)}
                            aria-label={t("table.selectRow")}
                            className="h-4 w-4 accent-[var(--color-primary)]"
                          />
                        </td>
                      )}
                      {columns.map((c) => (
                        <td
                          key={c.key}
                          className={cn(
                            "px-3 py-2.5 align-middle",
                            c.align === "end"
                              ? "text-end"
                              : c.align === "center"
                                ? "text-center"
                                : "text-start",
                            c.secondary && "hidden md:table-cell",
                          )}
                        >
                          {c.render(row)}
                        </td>
                      ))}
                      {showActionColumn && (
                        <td className="whitespace-nowrap px-3 py-1.5 text-end">
                          <RowActionGroup
                            row={row}
                            actions={visibleRowActions}
                            variant="row"
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
            </tbody>
            {!loading && !error && rows.length > 0 && footer && (() => {
              const cells = footer(rows);
              return (
                <tfoot>
                  <tr className="border-t border-[var(--border)] bg-[var(--surface-muted)]/60 align-top font-semibold">
                    {showCheckbox && <td className="px-3 py-2" />}
                    {(() => {
                      const out: React.ReactNode[] = [];
                      for (let i = 0; i < columns.length; i++) {
                        const c = columns[i];
                        let span = 1;
                        const want = footerSpan?.[c.key] ?? 1;
                        while (
                          span < want &&
                          i + span < columns.length &&
                          cells[columns[i + span].key] == null
                        ) {
                          span += 1;
                        }
                        out.push(
                          <td
                            key={c.key}
                            colSpan={span > 1 ? span : undefined}
                            className={cn(
                              "px-3 py-2",
                              c.align === "end"
                                ? "text-end"
                                : c.align === "center"
                                  ? "text-center"
                                  : "text-start",
                              c.secondary && "hidden md:table-cell",
                            )}
                          >
                            {cells[c.key] ?? null}
                          </td>,
                        );
                        i += span - 1;
                      }
                      return out;
                    })()}
                    {showActionColumn && <td className="px-3 py-2" />}
                  </tr>
                </tfoot>
              );
            })()}
            {!loading && !error && rows.length > 0 && footer === undefined && (() => {
              const hasPayableTotal = rows.length > 0 && "payableTotal" in (rows[0] as any);
              if (!hasPayableTotal) return null;

              const totals: Record<string, string> = {};
              let totalCalls = 0;
              rows.forEach((row: any) => {
                if (row.payableTotal && row.currencySymbol) {
                  const key = row.currencySymbol;
                  const curr = totals[key] || "0.00";
                  const a = Number(curr);
                  const b = Number(row.payableTotal);
                  totals[key] = (a + b).toFixed(2);
                }
                if (typeof row.callAttempts === "number") {
                  totalCalls += row.callAttempts;
                }
              });

              const callsColIdx = columns.findIndex((c) => c.key === "calls");
              const productColIdx = columns.findIndex((c) => c.key === "product");
              const beforeCallsSpan = callsColIdx >= 0 ? callsColIdx : columns.length - 2;
              const afterCallsSpan = columns.length - beforeCallsSpan - 1;

              return (
                <tfoot>
                  <tr className="bg-[var(--surface-muted)]/60 font-semibold">
                    {showCheckbox && <td className="px-3 py-2.5" />}
                    {productColIdx >= 0 && productColIdx < callsColIdx ? (
                      <>
                        <td colSpan={productColIdx} className="px-3 py-2.5 text-start border-r border-[var(--border)]">
                          Total ({rows.length})
                        </td>
                        <td className="px-3 py-2.5 text-start border-r border-[var(--border)] whitespace-nowrap">
                          {Object.entries(totals).map(([currency, total], i, arr) => (
                            <span key={currency} className="inline-flex items-center gap-1 text-sm">
                              <span dir="ltr" style={{ unicodeBidi: "isolate" }}>{total} {currency}</span>
                              {i < arr.length - 1 && <span className="mx-1 text-[var(--text-muted)]">/</span>}
                            </span>
                          ))}
                        </td>
                        <td colSpan={callsColIdx - productColIdx - 1} className="px-3 py-2.5 text-start border-r border-[var(--border)]">
                          -
                        </td>
                      </>
                    ) : (
                      <td colSpan={beforeCallsSpan} className="px-3 py-2.5 text-start border-r border-[var(--border)]">
                        -
                      </td>
                    )}
                    {callsColIdx >= 0 && (
                      <td key="calls" className="px-3 py-2.5 text-end border-r border-[var(--border)] whitespace-nowrap">
                        {totalCalls} Call{totalCalls !== 1 ? 's' : ''}
                      </td>
                    )}
                    {afterCallsSpan > 0 && (
                      <td colSpan={afterCallsSpan} className="px-3 py-2.5 text-start">
                        -
                      </td>
                    )}
                    {showActionColumn && <td className="px-3 py-2.5" />}
                  </tr>
                </tfoot>
              );
            })()}
          </table>
        </div>
        )}

        {/* ── Row 3: pagination ──
            Nothing to page through when the table is empty — a disabled
            "‹ 1 ›" bar under an empty-state graphic is dead chrome, not a
            control. */}
        {page && page.pageInfo.total > 0 && (
          <Pagination
            info={page.pageInfo}
            onPage={table.setPage}
            onPerPage={table.setPerPage}
            t={t}
            mobile={isMobile}
          />
        )}
      </div>

      {isMobile && (
        <MobileActionBar
          onFilters={() => setFilterOpen(true)}
          onSearch={() => setSearchOpen(true)}
          onExport={exportKind ? () => setExportOpen(true) : undefined}
          actions={[...visibleHeaderActions, ...visibleToolbarActions]}
          activeFilters={table.activeCount}
          searchActive={Boolean(state.values.search)}
          t={t}
        />
      )}

      <SearchSheet
        open={searchOpen}
        value={(state.values.search as string) ?? ""}
        onClose={() => setSearchOpen(false)}
        onSubmit={(q) => table.setFilter("search", q || undefined)}
        onFilters={() => {
          setSearchOpen(false);
          setFilterOpen(true);
        }}
        t={t}
      />

      <FilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        filters={filters}
        state={state}
        showDate={showDate}
        onApply={(values, date) => table.applyFilters(values, date)}
        onClear={table.clearAll}
        t={t}
      />

      <ExportDialog
        open={exportOpen && Boolean(exportKind)}
        onClose={() => setExportOpen(false)}
        kind={exportKind ?? ""}
        state={exportState}
        showDate={showDate}
        total={page?.pageInfo.total}
        // Ticked rows → export exactly those; none ticked → whole filtered set.
        selectedIds={[...selected]}
        t={t}
        buildArgs={exportArgs}
        exportApi={exportApi}
        columnOptions={exportColumns}
      />
    </div>
  );
}

/** Bulk menu — appears only while rows are ticked, acts only on those rows. */
function BulkMenu<Row>({
  actions,
  rows,
  count,
  t,
  align = "end",
}: {
  actions: Array<BulkAction<Row>>;
  rows: Row[];
  count: number;
  t: Translate;
  /** Which edge of the button the menu hangs from. The mobile strip puts the
   *  button at the start of the row, so it must open toward the end. */
  align?: "start" | "end";
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="relative">
      <Button size="sm" variant="secondary" onClick={() => setOpen((o) => !o)}>
        {t("table.bulkActions", { n: count })}
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className={cn("absolute z-40 mt-1 min-w-48 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-xl", align === "start" ? "start-0" : "end-0")}>
            {actions.map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={() => {
                  a.onSelect(rows);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-[var(--surface-muted)]",
                  a.tone === "danger" && "text-danger",
                )}
              >
                {a.icon}
                {a.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function FilterIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 5h18M6 12h12M10 19h4" strokeLinecap="round" />
    </svg>
  );
}

function ExportIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ActionBadge({ count }: { count: number }) {
  return (
    <span className="pointer-events-none absolute -end-1.5 -top-1.5 min-w-[18px] rounded-full bg-[var(--color-danger)] px-1 text-center text-[11px] font-bold leading-[18px] tabular-nums text-white">
      {count > 99 ? "99+" : count}
    </span>
  );
}
