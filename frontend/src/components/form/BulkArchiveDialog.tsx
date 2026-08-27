"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { archiveManyEntities } from "@/lib/api/admin-mutations";

/**
 * The ONE bulk-archive confirmation, for every section.
 *
 * Sibling to `ArchiveDialog` (the single-row one): same idea, plural. A page
 * wires it by handing over its `entity` key and the ticked rows' ids — nothing
 * else changes between sections. The server archives the whole selection as one
 * batch, so this dialog talks about a batch that can be restored as a unit
 * rather than N independent deletes.
 *
 * No per-item blast radius here, on purpose: that is what the single dialog is
 * for. At bulk scale the honest, scannable thing to show is the count and the
 * fact that it is reversible in one action.
 */
export interface BulkArchiveDialogProps {
  open: boolean;
  onClose: () => void;
  /** EntityKey — "user", "product", "category", … Same value the row action uses. */
  entity: string;
  ids: string[];
  /** Refetch + clear selection. */
  onDone: () => void;
}

export function BulkArchiveDialog({
  open,
  onClose,
  entity,
  ids,
  onDone,
}: BulkArchiveDialogProps) {
  const { t } = useI18n();
  const [busy, setBusy] = React.useState(false);
  const n = ids.length;

  const confirm = (): void => {
    setBusy(true);
    archiveManyEntities(entity, ids)
      .then(() => {
        notify.success(t("bulk.archived", { n }));
        onDone();
        onClose();
      })
      .catch((e: unknown) => notify.error(friendlyMessage(e).message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      tone="danger"
      size="sm"
      title={t("bulk.archive.title", { n })}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={confirm}
            loading={busy}
          >
            {t("bulk.archive.confirm", { n })}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--text-body)]">
        {t("bulk.archive.body", { n })}
      </p>
    </Modal>
  );
}
