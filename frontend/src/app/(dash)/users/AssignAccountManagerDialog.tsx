"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  fetchAccountManagers,
  type AccountManagerOption,
} from "@/lib/api/admin";
import { assignAccountManager } from "@/lib/api/admin-mutations";

/**
 * Set (or clear) the ACCOUNT MANAGER of one or more users — `users.account_manager_id`.
 *
 * The mirror of the Orders `AssignOrderDialog`: one dialog for the bulk action,
 * the copy adapts to the selection size. The picker is the server's cached
 * directory of eligible managers (`adminAccountManagerOptions`), so it never
 * offers someone the mutation would then reject.
 *
 * The whole control is behind `users.assignManager` at the call site.
 */
interface Props {
  open: boolean;
  /** Users to (re)assign. Non-merchant rows are skipped server-side. */
  userIds: string[];
  onClose: () => void;
  /** Fired after a successful assign/clear so the list can refetch. */
  onDone: () => void;
}

export function AssignAccountManagerDialog({
  open,
  userIds,
  onClose,
  onDone,
}: Props) {
  const { t } = useI18n();
  // The parent keys this component by the selection, so every open is a fresh
  // mount: initial state is the reset state, and the effect only fetches.
  const [managers, setManagers] = React.useState<AccountManagerOption[]>([]);
  const [managerId, setManagerId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // `loading` starts true and the parent keys this component by the
    // selection, so every open is a fresh mount — no need to reset it here
    // (and doing so trips react-hooks/set-state-in-effect).
    fetchAccountManagers()
      .then((list) => !cancelled && setManagers(list))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const count = userIds.length;
  const countLabel =
    count === 1 ? t("users.oneUser") : t("users.nUsers", { n: count });

  const submit = (clear: boolean): void => {
    if (!clear && !managerId) return;
    setBusy(true);
    assignAccountManager(userIds, clear ? null : managerId)
      .then((n) => {
        notify.success(
          clear
            ? t("users.assignMgrCleared", { n })
            : t("users.assignMgrDone", { n }),
        );
        onDone();
        onClose();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  const selected = managers.find((m) => m.id === managerId) ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={loading}
      title={t("users.assignMgrTitle")}
      description={t("users.assignMgrBody", { n: countLabel })}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => submit(true)}
            disabled={busy}
          >
            {t("users.assignMgrClear")}
          </Button>
          <Button
            size="sm"
            onClick={() => submit(false)}
            disabled={busy || !managerId}
          >
            {t("users.assignManager")}
          </Button>
        </>
      }
    >
      {!loading && managers.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">
          {t("users.assignMgrNone")}
        </p>
      ) : (
        <Select
          autoFocus
          isSearchable
          placeholder={t("users.assignMgrPick")}
          value={
            selected ? { value: selected.id, label: selected.label } : null
          }
          onChange={(o) =>
            setManagerId((o as { value: string } | null)?.value ?? null)
          }
          options={managers.map((m) => ({ value: m.id, label: m.label }))}
        />
      )}
    </Modal>
  );
}
