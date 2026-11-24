"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Field, INPUT } from "@/components/orders/ui";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { fetchOrderAgents, type OrderAgentOption } from "@/lib/api/orders";
import {
  createClientGroup,
  fetchClientGroupOptions,
  renameClientGroup,
  setClientGroupAgents,
  setClientGroups,
  type ClientGroupRow,
} from "@/lib/api/clients";

/** Click a Group chip on a Clients row: every group this client is filed in. */
export function ClientGroupsDialog({
  client,
  onClose,
}: {
  client: { name: string; groups: Array<{ id: number; name: string }> } | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal
      open={client !== null}
      onClose={onClose}
      size="sm"
      title={t("clients.groupsTitle", { name: client?.name ?? "" })}
    >
      <ul className="flex flex-wrap gap-2">
        {(client?.groups ?? []).map((g) => (
          <li
            key={g.id}
            className="rounded-full bg-primary-500/10 px-3 py-1 text-sm font-semibold text-primary-600 dark:text-primary-300"
          >
            {g.name}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/**
 * The small pop-up behind the two bulk actions. Set Group files the ticked clients
 * into the chosen groups; Remove Group takes them OUT of the chosen groups (any
 * other group they hold stays). It never deletes a group or a client.
 */
export function GroupPickerDialog({
  mode,
  clientIds,
  onClose,
  onDone,
}: {
  /** null = closed. */
  mode: "add" | "remove" | null;
  clientIds: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const open = mode !== null;
  const [groups, setGroups] = React.useState<Array<{ id: number; name: string }>>([]);
  const [picked, setPicked] = React.useState<Set<number>>(new Set());
  const [filter, setFilter] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPicked(new Set());
    setFilter("");
    setLoading(true);
    fetchClientGroupOptions()
      .then((g) => !cancelled && setGroups(g))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const shown = groups.filter((g) => g.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const toggle = (id: number): void =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const submit = (): void => {
    if (!mode || picked.size === 0) return;
    setBusy(true);
    setClientGroups({ clientIds, groupIds: [...picked], mode })
      .then(() => {
        notify.success(
          t(mode === "add" ? "clients.groupSet" : "clients.groupRemoved", { n: clientIds.length }),
        );
        onDone();
        onClose();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={loading}
      size="sm"
      title={t(mode === "remove" ? "clients.removeGroup" : "clients.setGroup")}
      description={t("clients.pickGroups")}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            variant={mode === "remove" ? "danger" : "primary"}
            onClick={submit}
            disabled={busy || picked.size === 0}
            loading={busy}
          >
            {t(mode === "remove" ? "clients.removeGroup" : "clients.setGroup")}
          </Button>
        </>
      }
    >
      {groups.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">{t("clients.noGroupsYet")}</p>
      ) : (
        <div className="space-y-2">
          {groups.length > 8 && (
            <input
              className={INPUT}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t("clients.col.group")}
            />
          )}
          <div className="max-h-64 space-y-1.5 overflow-y-auto">
            {shown.map((g) => (
              <Checkbox
                key={g.id}
                checked={picked.has(g.id)}
                onChange={() => toggle(g.id)}
                label={<span className="text-[var(--text)]">{g.name}</span>}
              />
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Create a group, or rename one (`group` given). */
export function GroupFormDialog({
  open,
  group,
  onClose,
  onDone,
}: {
  open: boolean;
  group: ClientGroupRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) setName(group?.name ?? "");
  }, [open, group]);

  const submit = (): void => {
    const v = name.trim();
    if (!v) return;
    setBusy(true);
    (group ? renameClientGroup(group.id, v) : createClientGroup(v))
      .then(() => {
        notify.success(t(group ? "groups.renamed" : "groups.created"));
        onDone();
        onClose();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      title={t(group ? "groups.edit" : "groups.create")}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={submit} disabled={busy || name.trim() === ""} loading={busy}>
            {t("groups.save")}
          </Button>
        </>
      }
    >
      <Field label={t("groups.nameLabel")} required>
        <input
          autoFocus
          className={INPUT}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
      </Field>
    </Modal>
  );
}

/** Assign a group to agents. An agent sees only the clients of the groups assigned to him. */
export function GroupAgentsDialog({
  group,
  onClose,
  onDone,
}: {
  group: ClientGroupRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const open = group !== null;
  const [agents, setAgents] = React.useState<OrderAgentOption[]>([]);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!group) return;
    let cancelled = false;
    setPicked(new Set(group.agents.map((a) => a.id)));
    setLoading(true);
    fetchOrderAgents()
      .then((a) => !cancelled && setAgents(a))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [group]);

  const toggle = (id: string): void =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const submit = (): void => {
    if (!group) return;
    setBusy(true);
    setClientGroupAgents(group.id, [...picked])
      .then(() => {
        notify.success(t("groups.agentsSaved"));
        onDone();
        onClose();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={loading}
      size="sm"
      title={t("groups.agentsTitle", { name: group?.name ?? "" })}
      description={t("groups.agentsHint")}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={submit} disabled={busy} loading={busy}>
            {t("groups.save")}
          </Button>
        </>
      }
    >
      {agents.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">{t("groups.noAgents")}</p>
      ) : (
        <div className="max-h-72 space-y-1.5 overflow-y-auto">
          {agents.map((a) => (
            <Checkbox
              key={a.id}
              checked={picked.has(a.id)}
              onChange={() => toggle(a.id)}
              label={<span className="text-[var(--text)]">{a.label}</span>}
            />
          ))}
        </div>
      )}
    </Modal>
  );
}
