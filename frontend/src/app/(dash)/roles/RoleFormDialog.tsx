"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { SelectField, TextField } from "@/components/form/Field";
import { saveRole } from "@/lib/api/admin-mutations";
import { fetchPermissions, type AdminPermissionRow, type AdminRoleRow } from "@/lib/api/admin";

/**
 * Role create/edit, including the permission matrix.
 *
 * The matrix is grouped by `permission.group` and offers a whole-group toggle,
 * because permissions come in `x.view` / `x.manage` pairs and granting a
 * section is what an admin actually intends. Ticking twenty boxes one at a time
 * is where a `.manage` gets granted without its `.view` and the section renders
 * empty for that role.
 *
 * `key` is DISABLED on edit. Code and seeds reference roles by key, so renaming
 * one silently detaches every reference — the server refuses it too; this makes
 * the refusal visible before the click.
 */
export function RoleFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminRoleRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = row !== null;

  const [name, setName] = React.useState("");
  const [key, setKey] = React.useState("");
  const [scope, setScope] = React.useState("admin");
  const [description, setDescription] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [all, setAll] = React.useState<AdminPermissionRow[]>([]);
  const [loadingPerms, setLoadingPerms] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setName(row?.name ?? "");
    setKey(row?.key ?? "");
    setScope(row?.scope ?? "admin");
    setDescription(row?.description ?? "");
    setSelected(new Set(row?.permissionIds ?? []));
  }, [open, row]);

  // The full permission list is not on the row — it is the same for every role,
  // so it is fetched once when the dialog opens rather than shipped with every
  // row of the table.
  React.useEffect(() => {
    if (!open || all.length > 0) return;
    setLoadingPerms(true);
    const q = new URLSearchParams({ page: "1", perPage: "500", date: "all" });
    fetchPermissions(q)
      .then((p) => setAll(p.rows))
      .catch(() => setError("Could not load the permission list."))
      .finally(() => setLoadingPerms(false));
  }, [open, all.length]);

  const groups = React.useMemo(() => {
    const m = new Map<string, AdminPermissionRow[]>();
    for (const p of all) {
      const list = m.get(p.group) ?? [];
      list.push(p);
      m.set(p.group, list);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [all]);

  const toggle = (id: string): void =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const toggleGroup = (perms: AdminPermissionRow[]): void =>
    setSelected((s) => {
      const n = new Set(s);
      const allOn = perms.every((p) => n.has(p.id));
      for (const p of perms) {
        if (allOn) n.delete(p.id);
        else n.add(p.id);
      }
      return n;
    });

  const save = async (): Promise<void> => {
    if (!name.trim() || !key.trim()) {
      setError("Name and key are both required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveRole({
        ...(row ? { id: row.id } : {}),
        name: name.trim(),
        key: key.trim(),
        scope,
        description: description.trim() || undefined,
        permissionIds: [...selected],
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={isEdit ? row.name : "New role"}
      description={t("page.roles")}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy && <Spinner />}
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" required autoFocus value={name} onChange={setName} maxLength={120} />
        <TextField
          label="Key"
          required
          value={key}
          onChange={(v) => setKey(v.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
          disabled={isEdit}
          hint={isEdit ? "Permanent — code references it" : "lowercase-with-dashes"}
          maxLength={120}
        />
        <SelectField
          label="Scope"
          value={scope}
          onChange={setScope}
          options={[
            { value: "admin", label: "Admin dashboard" },
            { value: "user", label: "Seller dashboard" },
          ]}
        />
        <TextField
          label="Description"
          value={description}
          onChange={setDescription}
          maxLength={255}
        />

        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Permissions
            <span className="ml-1 font-normal normal-case text-[var(--text-muted)]">
              ({selected.size} of {all.length})
            </span>
          </span>

          {loadingPerms && (
            <p className="text-xs text-[var(--text-muted)]">Loading permissions…</p>
          )}

          <div className="max-h-72 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            {groups.map(([group, perms]) => {
              const allOn = perms.every((p) => selected.has(p.id));
              const someOn = !allOn && perms.some((p) => selected.has(p.id));
              return (
                <div key={group} className="border-b border-[var(--border)] last:border-0">
                  <div className="flex items-center gap-2 bg-[var(--surface-2)] px-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={allOn}
                      // Indeterminate is the honest state for a partly-granted
                      // group: an unchecked box would say "none of this", which
                      // is wrong and invites re-ticking the whole group.
                      ref={(el) => {
                        if (el) el.indeterminate = someOn;
                      }}
                      onChange={() => toggleGroup(perms)}
                      className="h-3.5 w-3.5 accent-[var(--color-primary)]"
                    />
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-body)]">
                      {group}
                    </span>
                  </div>
                  <div className="grid gap-1 px-3 py-2 sm:grid-cols-2">
                    {perms.map((p) => (
                      <label key={p.id} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={selected.has(p.id)}
                          onChange={() => toggle(p.id)}
                          className="h-3.5 w-3.5 accent-[var(--color-primary)]"
                        />
                        <span className="font-mono text-[11px]">{p.key}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
