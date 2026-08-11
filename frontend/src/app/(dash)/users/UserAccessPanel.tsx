"use client";

import * as React from "react";
import Select from "react-select";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { notify } from "@/lib/notify";
import { permissionLabel } from "@/lib/permission-label";
import { fetchAllPermissions, type AdminPermissionRow, type RoleChip } from "@/lib/api/admin";

/**
 * Roles and permissions for ONE user, admin edit page.
 *
 * TWO SEPARATE CONCERNS SHARING A TAB, NOT A FORM.
 *
 *  - Roles (`RolesMultiSelect`) is bound to the SAME `roleIds` state the rest
 *    of the Access card already uses and saves through `saveUser` — it is a
 *    themed `react-select`, not a new field. The old checkbox grid read as a
 *    permissions dump before you had even chosen anything; this reads as a
 *    choice, the same way the product Keywords field does.
 *
 *  - Custom permission overrides (`PermissionOverridesPanel`) is a genuinely
 *    DIFFERENT mutation (`adminSetUserPermissionOverrides` writes
 *    `user_permissions`, not `user_roles`), so it keeps its own Save button —
 *    merging it into `saveUser`'s submit would mean guessing which of two
 *    unrelated writes should roll back if the other fails. It stays
 *    collapsed by default specifically so a tab most admins never touch does
 *    not cost a second visible Save button on every visit.
 */

const selectClassNames = {
  control: ({ isFocused }: { isFocused: boolean }) =>
    cn(
      "min-h-11 rounded-[var(--radius-md)] border bg-[var(--surface)] px-2 text-sm text-[var(--text)] transition-colors",
      isFocused ? "border-primary-500 ring-2 ring-[var(--ring)]/30" : "border-[var(--border)]",
    ),
  valueContainer: () => "px-1.5 gap-1 py-1",
  placeholder: () => "text-[var(--text-muted)]",
  input: () => "text-[var(--text)]",
  indicatorsContainer: () => "text-[var(--text-muted)]",
  indicatorSeparator: () => "bg-[var(--border)]",
  dropdownIndicator: () => "px-1.5",
  clearIndicator: () => "px-1.5",
  multiValue: () =>
    "rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden",
  multiValueLabel: () => "px-2 py-0.5 text-xs text-[var(--text)]",
  multiValueRemove: () => "px-1.5 text-[var(--text-muted)] hover:bg-danger/15 hover:text-danger",
  menu: () =>
    "mt-1.5 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-lg",
  menuList: () => "p-1 max-h-64",
  option: ({ isFocused, isSelected }: { isFocused: boolean; isSelected: boolean }) =>
    cn(
      "cursor-pointer rounded-[var(--radius-xs)] px-3 py-2 text-sm",
      isSelected
        ? "bg-primary-600 text-white"
        : isFocused
          ? "bg-[var(--surface-muted)] text-[var(--text)]"
          : "text-[var(--text)]",
    ),
  noOptionsMessage: () => "px-3 py-2 text-sm text-[var(--text-muted)]",
} as const;

/**
 * Multi-select over the role catalogue, themed exactly like the product
 * Keywords field. `roles` must be `fetchRoleOptions`'s result (it carries
 * `permissionIds`, which `PermissionOverridesPanel` needs) — a plain role
 * chip list without it would silently under-count "total permissions".
 */
export function RolesMultiSelect({
  roles,
  selected,
  onChange,
  disabled,
}: {
  roles: RoleChip[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  disabled?: boolean;
}) {
  const id = React.useId();
  const options = roles.map((r) => ({ value: r.id, label: `${r.name} (${r.scope})` }));
  const value = options.filter((o) => selected.has(o.value));

  return (
    <Select
      isMulti
      instanceId={id}
      unstyled
      isDisabled={disabled}
      menuPosition="absolute"
      options={options}
      value={value}
      onChange={(sel) => onChange(new Set(sel.map((s) => s.value)))}
      placeholder="Search and select roles…"
      classNames={selectClassNames}
    />
  );
}

function PermissionPill({
  label,
  custom,
  title,
}: {
  label: string;
  custom?: boolean;
  /** The raw `permission.key` — shown on hover for whoever wants the exact
   *  backend name; the pill itself only ever shows the human label. */
  title?: string;
}) {
  const source = custom ? "Granted individually, on top of the roles above" : "Granted by a role";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold",
        custom
          ? "bg-success/15 text-success"
          : "bg-[var(--surface-muted)] text-[var(--text-body)]",
      )}
      title={title ? `${title} — ${source}` : source}
    >
      {label}
    </span>
  );
}

/**
 * "Total permissions this user has" (roles ∪ custom overrides), plus a
 * collapsed-by-default picker to add extra ones.
 *
 * `roleIds` and `overrideIds` are the CURRENT, possibly-unsaved selections —
 * the pill queue is a live preview of what will be in effect once both the
 * Access card and (if expanded) this panel are saved, not a re-fetch of what
 * is in the database right now. It is a display, not a mutation decision —
 * the actual grant is decided in the transaction on the server either way.
 */
export function PermissionOverridesPanel({
  roles,
  roleIds,
  overrideIds,
  onOverrideIdsChange,
  onSave,
  busy,
}: {
  roles: RoleChip[];
  roleIds: ReadonlySet<string>;
  /** Null while the user's current overrides are still loading. */
  overrideIds: string[] | null;
  onOverrideIdsChange: (next: string[]) => void;
  onSave: () => void;
  busy: boolean;
}) {
  const [allPermissions, setAllPermissions] = React.useState<AdminPermissionRow[]>([]);
  const [expanded, setExpanded] = React.useState(false);
  const selectId = React.useId();

  React.useEffect(() => {
    fetchAllPermissions()
      .then(setAllPermissions)
      .catch(() => notify.warning("Could not load the permission catalog."));
  }, []);

  const permissionById = React.useMemo(
    () => new Map(allPermissions.map((p) => [p.id, p])),
    [allPermissions],
  );

  const rolePermissionIds = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of roles) {
      if (roleIds.has(r.id)) for (const pid of r.permissionIds ?? []) set.add(pid);
    }
    return set;
  }, [roles, roleIds]);

  const totalIds = React.useMemo(() => {
    const set = new Set(rolePermissionIds);
    for (const id of overrideIds ?? []) set.add(id);
    return [...set].sort((a, b) => {
      const la = permissionById.get(a);
      const lb = permissionById.get(b);
      const ka = la ? permissionLabel(la) : a;
      const kb = lb ? permissionLabel(lb) : b;
      return ka.localeCompare(kb);
    });
  }, [rolePermissionIds, overrideIds, permissionById]);

  // `key` rides along on the option so the search box still matches
  // "users.manage" verbatim — the visible label is humanized, but an admin
  // who already knows the backend name should not lose the ability to type it.
  const permissionOptions = allPermissions.map((p) => ({
    value: p.id,
    label: permissionLabel(p),
    key: p.key,
  }));
  const selectedOverrideOptions = permissionOptions.filter((o) =>
    (overrideIds ?? []).includes(o.value),
  );

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-xs)]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-base font-bold text-[var(--text-strong)]">
          Total permissions
          <span className="ml-1.5 font-normal normal-case text-[var(--text-muted)]">
            — {totalIds.length} from the roles above, plus anything added below
          </span>
        </h2>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {overrideIds === null ? (
          <span className="text-sm text-[var(--text-muted)]">Loading…</span>
        ) : totalIds.length === 0 ? (
          <span className="text-sm text-[var(--text-muted)]">No permissions yet.</span>
        ) : (
          totalIds.map((id) => {
            const p = permissionById.get(id);
            return (
              <PermissionPill
                key={id}
                label={p ? permissionLabel(p) : id}
                title={p?.key}
                custom={!rolePermissionIds.has(id)}
              />
            );
          })
        )}
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
        aria-expanded={expanded}
      >
        <svg
          viewBox="0 0 24 24"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("transition-transform", expanded && "rotate-90")}
          aria-hidden
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
        {expanded ? "Hide" : "Show"} all permissions — add one individually
      </button>

      {expanded && (
        <div className="mt-3 space-y-3 border-t border-[var(--border)] pt-3">
          <p className="text-xs text-[var(--text-muted)]">
            Granted to THIS user only, on top of whatever their roles already cover — a single
            extra permission, not a new role. Removing one here does not touch the roles above.
          </p>
          <Select
            isMulti
            instanceId={selectId}
            unstyled
            isLoading={overrideIds === null}
            menuPosition="absolute"
            options={permissionOptions}
            value={selectedOverrideOptions}
            onChange={(sel) => onOverrideIdsChange(sel.map((s) => s.value))}
            placeholder="Search permissions by name or key…"
            // The label is humanized text now, not `dot.case` — an admin who
            // already knows the backend key (from a log line, a bug report)
            // must still be able to type it and land on the right option.
            filterOption={(option, input) => {
              const q = input.toLowerCase();
              if (!q) return true;
              const data = option.data as { label: string; key: string };
              return (
                data.label.toLowerCase().includes(q) || data.key.toLowerCase().includes(q)
              );
            }}
            classNames={selectClassNames}
          />
          <div className="flex justify-end">
            <Button size="sm" onClick={onSave} disabled={busy || overrideIds === null}>
              {busy && <Spinner />}
              Save permissions
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
