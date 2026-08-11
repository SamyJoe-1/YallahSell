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
   * `warning` amber, `danger` red (destructive, and only destructive),
   * `default` grey (neutral). See RowActionGroup.
   */
  tone?: "default" | "primary" | "danger" | "warning" | "success";
  onSelect: (row: Row) => void;
  /** Per-row availability — a suspended user cannot be suspended again. */
  disabled?: (row: Row) => boolean;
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
  variant?: "primary" | "accent" | "outline" | "ghost";
  icon?: React.ReactNode;
  permission?: string;
}

// ── Filters ──────────────────────────────────────────────────────────────────

export type FilterKind = "search" | "select" | "multiselect" | "bool" | "date";

export interface FilterOption {
  value: string;
  label: string;
  /** Optional leading mark — a flag, a status dot. */
  icon?: React.ReactNode;
}

export interface FilterDef {
  key: string;
  label: string;
  kind: FilterKind;
  /** `select` / `multiselect` only. Static, or loaded once by the page. */
  options?: FilterOption[];
  /** `select` with many options gets a type-to-filter box above the list. */
  searchable?: boolean;
  placeholder?: string;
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
  | "this_year"
  | "custom"
  | "all";

export const DATE_PRESETS: DatePreset[] = [
  "today",
  "yesterday",
  "this_week",
  "this_month",
  "this_year",
  "all",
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
