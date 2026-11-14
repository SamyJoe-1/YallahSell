"use client";

import * as React from "react";
import { ApiManagerShell } from "@/components/api-manager/ApiManagerShell";
import { MerchantStoreForm } from "@/components/api-manager/MerchantSettings";
import { fetchApiManagerOverview, type ApiManagerOverview } from "@/lib/api/apiManager";
import { friendlyMessage } from "@/lib/useResource";

/**
 * Merchant → API Manager (shown only with the `api-manager.view` permission).
 * No store yet ⇒ the one-time setup form (a merchant can have ONE store, ever);
 * otherwise straight to the manager tabs.
 */
export default function ApiManagerPage() {
  const [data, setData] = React.useState<ApiManagerOverview | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const reload = React.useCallback(() => setTick((n) => n + 1), []);

  React.useEffect(() => {
    let live = true;
    fetchApiManagerOverview()
      .then((d) => live && (setData(d), setErr(null)))
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [tick]);

  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!data) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;

  return (
    <div className="mx-auto max-w-6xl">
      {!data.store && <h1 className="mb-4 text-xl font-semibold">API Manager</h1>}
      {data.store ? (
        <ApiManagerShell
          staff={false}
          merchantId={null}
          merchantName={null}
          apiKey={data.key}
          stores={[data.store]}
          onChanged={reload}
        />
      ) : (
        <MerchantStoreForm store={null} onSaved={reload} />
      )}
    </div>
  );
}
