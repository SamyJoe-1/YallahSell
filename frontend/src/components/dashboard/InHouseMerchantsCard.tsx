"use client";

import * as React from "react";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/shell/Skeleton";
import { fetchInHouseMerchants, setInHouseMerchants } from "@/lib/api/settings";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

/**
 * "YallahSell Merchants" — the company's own merchant accounts, as user ids
 * ("5212,5921,5485"). Their orders leave the normal Orders queue and appear
 * under Cold Orders. The server parses, de-duplicates and verifies the ids (and
 * drops its cache), so this is just a text field and a Save.
 */
export function InHouseMerchantsCard() {
  // The last value the server confirmed — Save is disabled until the text differs.
  const [saved, setSaved] = React.useState<string | null>(null);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>();

  React.useEffect(() => {
    fetchInHouseMerchants()
      .then((ids) => {
        const v = ids.join(",");
        setSaved(v);
        setText(v);
      })
      .catch((e) => setError(friendlyMessage(e).message));
  }, []);

  const dirty = saved !== null && text.trim() !== saved;

  const onSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const ids = await setInHouseMerchants(text);
      const v = ids.join(",");
      setSaved(v);
      setText(v);
      notify.success(ids.length ? `${ids.length} in-house merchant(s) saved` : "In-house merchants cleared");
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      setError(message);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardBody className="space-y-3">
        <div>
          <CardTitle>YallahSell Merchants</CardTitle>
          <CardDescription>
            User ids of the company&apos;s own merchant accounts, comma-separated. Their orders
            move out of Orders into Cold Orders. Those accounts themselves still see an ordinary
            merchant dashboard.
          </CardDescription>
        </div>

        {saved === null && !error ? (
          <Skeleton className="h-9 w-64" />
        ) : (
          <form onSubmit={onSave} className="w-64 max-w-full">
            <Input
              aria-label="YallahSell Merchants user ids"
              placeholder="5212,5921,5485"
              inputMode="numeric"
              value={text}
              onChange={(e) => setText(e.target.value)}
              error={error}
              disabled={busy || saved === null}
              className="h-9 pr-16"
              rightSlot={
                <Button type="submit" size="sm" className="h-7 px-2.5 text-xs" loading={busy} disabled={!dirty || busy}>
                  Save
                </Button>
              }
            />
          </form>
        )}
      </CardBody>
    </Card>
  );
}
