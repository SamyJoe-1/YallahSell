import type * as React from "react";

/**
 * The vocabulary every list page speaks.
 *
 * A page supplies COLUMNS, FILTERS and ACTIONS. It supplies no markup, no
 * pagination, no selection logic, no export wiring — those exist once, in
 * DataTable. That is the whole contract: "all products" and "all orders" differ
 * in this file's worth of configuration and in nothing else.
 */

export interface Column<Row> {
  /** Stable id. Also the sort key sent to the API when `sortable`. */
  key: string;
  label: string;
  /** Cell renderer. Receives the whole row — most columns need more than one field. */
  render: (row: Row) => React.ReactNode;
  sortable?: boolean;
  align?: "start" | "center" | "end";
  /** Hide below `md`. Dense admin tables must survive a laptop, not just a monitor. */
  secondary?: boolean;
  width?: string;

  /**
   * The card's headline on mobile — rendered large and accented at the top of
   * the card instead of as a `key: value` line. Exactly one column per page
   * should carry it (usually ID or the entity name); the mobile card is a
   * different reading order from a table row, and something has to be the
   * thing you scan for.
   */
  primary?: boolean;
  /** Suppress on the mobile card. For columns whose value is already implied. */
  hideOnCard?: boolean;
}

export interface RowAction<Row> {
  key: string;
  label: string;
  icon: React.ReactNode;
  /**
   * The button's fill. Every row action renders as a SOLID button:
   * `primary` blue (edit / open), `success` green (restore, approve),
   * `info` sky (a non-destructive state toggle, e.g. re-enable),
   * `warning` amber, `danger` red (destructive, and only destructive),
   * `secondary` muted (a reversible off-switch, e.g. disable an account),
   * `default` grey (neutral). See RowActionGroup.
   */
  tone?:
    | "default"
    | "primary"
    | "danger"
    | "warning"
    | "success"
    | "info"
    | "secondary";
  onSelect: (row: Row) => void;
  /**
   * Collapse this action into the shared "Options" overflow menu instead of
   * giving it its own button in the segmented group. The Action cell then reads
   * as the few high-frequency verbs (View, Delete) plus one "Options" trigger
   * that opens the rest in a dropdown on desktop and a bottom sheet on mobile.
   * Grouping is decided by the page, not the row — a `menu` action is always in
   * the menu; `hidden` still removes it entirely.
   */
  menu?: boolean;
  /** Pin this plain button BEFORE the Options trigger even if it is destructive. */
  beforeMenu?: boolean;
  /**
   * Inline action that renders AFTER the "Options" trigger (default: before it,
   * unless `tone: "danger"`). Lets a page put Options in the middle of a pill of
   * plain actions — View · Options · Stock.
   */
  afterMenu?: boolean;
  /** Per-row availability — a suspended user cannot be suspended again. */
  disabled?: (row: Row) => boolean;
  /**
   * Per-row hover text, overriding the default (the label). Use it to say WHY a
   * `disabled` row is disabled — e.g. a "View" action that is off until the
   * product clears approval shows "Under review" instead of "View".
   */
  title?: (row: Row) => string | undefined;
  /**
   * Per-row PRESENCE, not just enablement — a merchant-only action (e.g.
   * "Products" on the Users table) on a non-merchant row. Unlike `disabled`,
   * a hidden action is not rendered at all: a greyed-out "Products" button on
   * an ops account invites a click that answers nothing, where its absence
   * answers immediately.
   */
  hidden?: (row: Row) => boolean;
  /**
   * Permission gate. The Action COLUMN disappears entirely when every action
   * is denied, rather than rendering an empty column with a header — a column
   * of nothing is worse than no column.
   */
  permission?: string;
}

export interface BulkAction<Row> {
  key: string;
  label: string;
  icon?: React.ReactNode;
  tone?: "default" | "danger";
  onSelect: (rows: Row[]) => void;
  permission?: string;
}

/** A button in the header's right-hand queue (Add, Marketplace, …). */
export interface HeaderAction {
  key: string;
  label: string;
  href?: string;
  onSelect?: () => void;
  variant?: "primary" | "accent" | "outline" | "ghost" | "danger";
  icon?: React.ReactNode;
  permission?: string;
  /** Red count bubble on the button's outer corner; hidden at 0. */
  badge?: number;
}

// ── Filters ──────────────────────────────────────────────────────────────────

export type FilterKind =
  | "search"
  | "select"
  | "multiselect"
  | "tagselect"
  | "bool"
  | "date"
  | "asyncselect"
  | "asyncmultiselect";

export interface FilterOption {
  value: string;
  label: string;
  /** Heading this option is listed under (`select` and `tagselect`). */
  group?: string;
  /** Optional leading mark — a flag, a status dot. */
  icon?: React.ReactNode;
}

export interface FilterDef {
  key: string;
  label: string;
  kind: FilterKind;
  /** `select` / `multiselect` / `tagselect` only. Static, or loaded once by the page. */
  options?: FilterOption[];
  /**
   * `select` with many options gets a type-to-filter box above the list.
   * `tagselect` is always type-to-filter; this flag has no effect there.
   */
  searchable?: boolean;
  placeholder?: string;
  /**
   * `asyncselect` / `asyncmultiselect` only — the catalogue is too big to
   * preload, so the panel queries the server as the user types (debounced) and
   * `loadOptions` returns the matches for that query. An empty string means
   * "the list before anyone types". `ctx.draft` is the panel's in-progress
   * filter values, so a dependent field (City) can scope to the Country the
   * user just picked but hasn't applied yet.
   */
  loadOptions?: (
    query: string,
    ctx: { draft: Record<string, string | string[] | undefined> },
  ) => Promise<FilterOption[]>;
  /**
   * `asyncselect` / `asyncmultiselect` only — a currently-applied value read
   * back from the URL has no entry in any static `options`, so this turns the
   * raw value into a label for the chip row. Returns undefined when the label
   * isn't known yet (the panel then shows the raw value until reopened).
   */
  resolveLabel?: (value: string) => string | undefined;
  /**
   * A filter whose available values depend on another filter's current value
   * (City needs a Country). The panel disables it and shows this hint until
   * `dependsOn` has a value.
   */
  dependsOn?: string;
  /**
   * `multiselect` / `asyncmultiselect` span the full grid row by default. Set
   * this to keep the field in a single column so two of them can share a row
   * (e.g. Product + SKU on the Orders filter panel).
   */
  halfWidth?: boolean;
  /**
   * `multiselect` / `asyncmultiselect` only — lay the field out exactly like a
   * plain single-column field: no full-row span and no halfWidth pairing, so
   * swapping a single picker for a multi one leaves the grid untouched.
   */
  inlineCell?: boolean;
  /**
   * `tagselect` only — accept ANY typed or pasted text as a chip (split on
   * whitespace / commas), not just picks from `options`. For id lists where the
   * user may paste values the page has never heard of. No dropdown is shown
   * unless the page also supplies `options`.
   */
  freeEntry?: boolean;
}

/**
 * Table state — the single source of truth, mirrored into the URL.
 *
 * IN THE URL ON PURPOSE. A filtered admin list is something people send to each
 * other ("look at this one"), reload after acting on a row, and reach with the
 * back button. State held only in React satisfies none of those: the link
 * arrives naked, the reload discards the work, and Back leaves the page.
 */
export interface TableState {
  page: number;
  perPage: number;
  sort?: string;
  dir: "asc" | "desc";
  datePreset: DatePreset;
  dateFrom?: string;
  dateTo?: string;
  /** Everything else, keyed by FilterDef.key. Arrays for multiselect. */
  values: Record<string, string | string[] | undefined>;
}

export type DatePreset =
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "last_90"
  | "this_year"
  /** Same window as `custom`, date-only (no time field) on both bounds. */
  | "custom_date"
  | "custom"
  | "all";

export const DATE_PRESETS: DatePreset[] = [
  "today",
  "yesterday",
  "this_week",
  "this_month",
  "last_90",
  "this_year",
  "all",
  "custom_date",
  "custom",
];

/** The page envelope, identical for every list — mirrors AdminPageInfo. */
export interface PageInfo {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
  clamped: boolean;
}

export interface TablePage<Row> {
  rows: Row[];
  pageInfo: PageInfo;
}
