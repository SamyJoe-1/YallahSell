"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { ApiManagerShell } from "@/components/api-manager/ApiManagerShell";
import { friendlyMessage } from "@/lib/useResource";
import { loadHubRows, type HubRow } from "@/lib/api/apiAccessHub";

/** Staff: manage one merchant's API Manager (Settings · Products Feed · Insert Order · Order Status). */
export default function ManageApiAccessPage() {
  const { key } = useParams<{ key: string }>();
  const [row, setRow] = React.useState<HubRow | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const reload = React.useCallback(() => setTick((n) => n + 1), []);

  React.useEffect(() => {
    let live = true;
    loadHubRows()
      .then((rows) => {
        if (!live) return;
        const found =
          rows.find((r) => r.key === key) ??
          (key.startsWith("m") ? rows.find((r) => `m${r.merchantId}` === key) : undefined);
        if (found) {
          setRow(found);
          setErr(null);
        } else setErr("Not found.");
      })
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [key, tick]);

  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!row) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;

  return (
    <div className="mx-auto max-w-6xl">
      <ApiManagerShell
        staff
        merchantId={row.merchantId}
        merchantName={row.merchantName}
        apiKey={row.apiKey}
        stores={row.stores}
        onChanged={reload}
      />

    </div>
  );
}
