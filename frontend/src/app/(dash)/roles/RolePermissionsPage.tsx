"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { permissionLabel } from "@/lib/permission-label";
import { saveRole } from "@/lib/api/admin-mutations";
import { fetchPermissions, fetchRole, type AdminPermissionRow, type AdminRoleRow } from "@/lib/api/admin";
import { ErrorState } from "@/components/feedback/ErrorState";

/**
 * A role's permission matrix — its OWN page, split off `RoleFormDialog`.
 *
 * Grouped by `permission.group` with a whole-group toggle, because
 * permissions come in `x.view` / `x.manage` pairs and granting a section is
 * what an admin actually intends — ticking twenty boxes one at a time is
 * where a `.manage` gets granted without its `.view` and the section renders
 * empty for that role.
 *
 * SAVES THROUGH THE SAME `saveRole` MUTATION as the identity dialog, because
 * there is no separate one on the server — `RoleInput` carries both. The
 * identity fields ride along UNCHANGED (fetched here, never edited on this
 * page) so a save here can never accidentally rename the role; only
 * `permissionIds` is actually new.
 */
export function RolePermissionsPage({ roleId }: { roleId: string }) {
  const { t } = useI18n();

  const [role, setRole] = React.useState<AdminRoleRow | null>(null);
  const [all, setAll] = React.useState<AdminPermissionRow[]>([]);
  const [selected, setSelected] = React.useState<Set<string> | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    Promise.all([
      fetchRole(roleId),
      // One page, not the Permissions table's paginated shape — the catalog
      // is a reference set (dozens, not thousands). `perPage: 200` is the
      // server's own ceiling (`AdminListArgs`), not a guess.
      fetchPermissions(new URLSearchParams({ page: "1", perPage: "200", date: "all" })),
    ])
      .then(([r, p]) => {
        if (!live) return;
        setRole(r);
        setAll(p.rows);
        setSelected(new Set(r.permissionIds));
      })
      .catch((e: unknown) => {
        if (!live) return;
        setLoadError(e instanceof Error ? e.message : "Could not load this role.");
      });
    return () => {
      live = false;
    };
  }, [roleId]);

  const groups = React.useMemo(() => {
    const m = new Map<string, AdminPermissionRow[]>();
    for (const p of all) {
      const list = m.get(p.group) ?? [];
      list.push(p);
      m.set(p.group, list);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [all]);

  const toggle = (id: string): void => {
    setSelected((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (perms: AdminPermissionRow[]): void => {
    setSelected((prev) => {
      const next = new Set(prev ?? []);
      const allOn = perms.every((p) => next.has(p.id));
      for (const p of perms) {
        if (allOn) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  };

  const save = async (): Promise<void> => {
    if (!role || !selected) return;
    setBusy(true);
    try {
      await saveRole({
        id: role.id,
        name: role.name,
        key: role.key,
        scope: role.scope,
        description: role.description ?? undefined,
        permissionIds: [...selected],
      });
      notify.success("Permissions saved.");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Could not save the permissions.");
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <ErrorState code={404} />;

  if (!role || !selected) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{role.name}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            Permissions — {selected.size} of {all.length} granted
          </p>
        </div>
        <Link href="/roles">
          <Button size="sm" variant="outline">
            ← {t("page.roles")}
          </Button>
        </Link>
      </div>

      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
        {groups.map(([group, perms]) => {
          const allOn = perms.every((p) => selected.has(p.id));
          const someOn = !allOn && perms.some((p) => selected.has(p.id));
          return (
            <div key={group} className="border-b border-[var(--border)] last:border-0">
              <div className="flex items-center gap-2.5 bg-[var(--surface-2)] px-4 py-2.5">
                <Checkbox
                  id={`group-${group}`}
                  checked={allOn}
                  // Indeterminate is the honest state for a partly-granted
                  // group: an unchecked box would say "none of this", which
                  // is wrong and invites re-ticking the whole group.
                  ref={(el) => {
                    if (el) el.indeterminate = someOn;
                  }}
                  onChange={() => toggleGroup(perms)}
                />
                <label
                  htmlFor={`group-${group}`}
                  className="cursor-pointer text-xs font-bold uppercase tracking-wide text-[var(--text-body)]"
                >
                  {group}
                </label>
              </div>
              {/* 1 column on a phone, up to 6 on a wide monitor — the label
                  is a full sentence now, not a `dot.case` token, so it needs
                  real room rather than a fixed 2-column grid. */}
              <div className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                {perms.map((p) => (
                  <Checkbox
                    key={p.id}
                    id={`perm-${p.id}`}
                    checked={selected.has(p.id)}
                    onChange={() => toggle(p.id)}
                    label={
                      <span className="flex flex-col gap-0.5">
                        <span className="text-[var(--text-strong)]">{permissionLabel(p)}</span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {p.key}
                        </span>
                      </span>
                    }
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/roles">
          <Button size="sm" variant="outline" disabled={busy}>
            {t("common.cancel")}
          </Button>
        </Link>
        <Button size="sm" onClick={() => void save()} disabled={busy}>
          {busy && <Spinner />}
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
