"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRowDialog } from "@/components/table/useRowDialog";
import { card } from "@/components/custom-platform/shared";
import { LimitDialog, SecretDialog } from "@/components/api-access/dialogs";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { generateAndCopy } from "@/lib/generateAndCopy";
import { friendlyMessage } from "@/lib/useResource";
import {
  deleteApiKey,
  generateApiKey,
  regenerateApiKey,
  setApiKeyBulkOrders,
  setApiKeyEnabled,
  setApiKeyMarketplace,
  unblockApiKey,
  type ApiKeyRow,
} from "@/lib/api/apiAccess";

const Field = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div>
    <dt className="text-xs text-[var(--text-muted)]">{k}</dt>
    <dd className="text-sm font-medium">{v}</dd>
  </div>
);

/** The merchant's public-API key: every option of the old API Access row menu. */
export function KeyPanel({
  merchantId,
  merchantName,
  apiKey,
  onChanged,
}: {
  merchantId: string | null;
  merchantName: string | null;
  apiKey: ApiKeyRow | null;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [secret, setSecret] = React.useState<string | null>(null);
  const limit = useRowDialog<ApiKeyRow>();
  const regen = useRowDialog<ApiKeyRow>();
  const del = useRowDialog<ApiKeyRow>();

  const run = async (fn: () => Promise<void>, ok: string): Promise<void> => {
    try {
      await fn();
      notify.success(ok);
      onChanged();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    }
  };

  if (!apiKey) {
    return (
      <div className={`${card} space-y-3`}>
        <h2 className="font-semibold">API key</h2>
        <p className="text-sm text-[var(--text-body)]">
          {merchantId
            ? `${merchantName ?? "This merchant"} has no API key yet.`
            : "Link this store to a merchant first (Store settings tab) to give it an API key."}
        </p>
        {merchantId && (
          <Button
            size="sm"
            onClick={() => void run(async () => setSecret(await generateAndCopy(generateApiKey(merchantId), (k) => k)), "Key generated")}
          >
            Generate key
          </Button>
        )}
        <SecretDialog secret={secret} onClose={() => setSecret(null)} />
      </div>
    );
  }

  return (
    <div className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">API key</h2>
        {apiKey.blocked ? (
          <Pill tone="danger">blocked</Pill>
        ) : apiKey.enabled ? (
          <Pill tone="success">active</Pill>
        ) : (
          <Pill tone="neutral">disabled</Pill>
        )}
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Field k="Key" v={<span dir="ltr">ysk_••••{apiKey.keyLast4}</span>} />
        <Field k="Calls this hour" v={`${apiKey.usedThisHour} / ${apiKey.hourlyLimit}`} />
        <Field k="Catalogue API" v={apiKey.canMarketplace ? "allowed" : "off"} />
        <Field k="Bulk orders API" v={apiKey.canBulkOrders ? "allowed" : "off"} />
        <Field k="Last used" v={apiKey.lastUsedAt ? apiKey.lastUsedAt.slice(0, 16).replace("T", " ") : "never"} />
        <Field k="Created" v={apiKey.createdAt.slice(0, 10)} />
        <Field k="Rotated" v={apiKey.rotatedAt ? apiKey.rotatedAt.slice(0, 10) : "—"} />
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={apiKey.enabled ? "danger" : "primary"}
          onClick={() =>
            void run(() => setApiKeyEnabled(apiKey.id, !apiKey.enabled), apiKey.enabled ? "Key disabled" : "Key enabled")
          }
        >
          {apiKey.enabled ? "Disable key" : "Enable key"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void run(() => setApiKeyMarketplace(apiKey.id, !apiKey.canMarketplace), "Catalogue access updated")}
        >
          {apiKey.canMarketplace ? "Turn catalogue API off" : "Allow catalogue API"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void run(() => setApiKeyBulkOrders(apiKey.id, !apiKey.canBulkOrders), "Bulk orders access updated")}
        >
          {apiKey.canBulkOrders ? "Turn bulk orders API off" : "Allow bulk orders API"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => limit.show(apiKey)}>
          Set call limit
        </Button>
        <Button size="sm" variant="outline" onClick={() => void run(() => unblockApiKey(apiKey.id), "Usage reset")}>
          Unblock / reset usage
        </Button>
        <Button size="sm" variant="outline" onClick={() => regen.show(apiKey)}>
          Regenerate
        </Button>
        <Button size="sm" variant="danger" className="ms-auto" onClick={() => del.show(apiKey)}>
          Delete key
        </Button>
      </div>

      <SecretDialog secret={secret} onClose={() => setSecret(null)} />
      <LimitDialog row={limit.open ? limit.row : null} onClose={limit.close} onSaved={onChanged} />
      <ConfirmDialog
        open={regen.open}
        onClose={regen.close}
        t={t}
        tone="default"
        title="Regenerate key"
        body={`The current key of ${apiKey.merchantName} stops working. The new key is shown once.`}
        confirmLabel="Regenerate"
        onConfirm={async () => {
          setSecret(await generateAndCopy(regenerateApiKey(apiKey.id), (k) => k));
          onChanged();
        }}
      />
      <ConfirmDialog
        open={del.open}
        onClose={del.close}
        t={t}
        title="Delete key"
        body={`${apiKey.merchantName} loses API access immediately. Their log history is kept.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          await deleteApiKey(apiKey.id);
          onChanged();
        }}
      />
    </div>
  );
}
