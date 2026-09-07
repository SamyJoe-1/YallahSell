"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Select, type SelectOption } from "@/components/ui/Select";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  disconnectGoogleAccount,
  fetchGoogleAccounts,
  getGoogleAuthorizeUrl,
  type GoogleAccount,
} from "@/lib/api/google";

/**
 * Pick the Google account a sheet connection reads through (048).
 *
 * Connect once — the consent screen — and the account then appears in this
 * list for every future sheet, no re-consent. "Connect a Google account"
 * navigates the browser straight to Google's consent URL (the API is
 * bearer-only and cannot redirect an authenticated request); Google returns
 * to the dashboard with `?google=connected`, and this list refetches.
 *
 * The parent owns the selected id — it goes into the save payload as
 * `googleAccountId`.
 */
export function GoogleAccountPicker({
  value,
  onChange,
  returnTo,
}: {
  value: string;
  onChange: (id: string) => void;
  /** Where Google should send the browser back to (this same wizard). */
  returnTo: string;
}) {
  const [accounts, setAccounts] = React.useState<GoogleAccount[] | null>(null);
  const [connecting, setConnecting] = React.useState(false);

  const reload = React.useCallback(() => {
    fetchGoogleAccounts()
      .then(setAccounts)
      .catch(() => setAccounts([]));
  }, []);

  React.useEffect(reload, [reload]);

  // A fresh `?google=connected` in the URL means we just came back from consent.
  React.useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("google") === "connected") {
      reload();
      // Preselect the account that was just linked, if the callback named it.
      const acc = p.get("account");
      if (acc) onChange(acc);
    }
  }, [reload, onChange]);

  const connect = async () => {
    setConnecting(true);
    try {
      const url = await getGoogleAuthorizeUrl(returnTo);
      window.location.assign(url);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
      setConnecting(false);
    }
  };

  const drop = async (id: string) => {
    try {
      await disconnectGoogleAccount(id);
      if (value === id) onChange("");
      reload();
      notify.success("Google account disconnected.");
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  const options: SelectOption[] = [
    { value: "", label: "— not linked —" },
    ...(accounts ?? []).map((a) => ({ value: a.id, label: a.email })),
  ];

  return (
    <div className="flex flex-col gap-2">
      <Select
        label="Google account"
        options={options}
        value={options.find((o) => o.value === value) ?? options[0]}
        onChange={(o) => onChange(o?.value ?? "")}
        isDisabled={accounts === null}
      />
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={connecting}
          onClick={connect}
        >
          Connect a Google account
        </Button>
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void drop(value)}
          >
            Disconnect
          </Button>
        )}
      </div>
      <p className="text-xs text-[var(--text-body)]">
        The poller reads the sheet with this account&rsquo;s permission. It needs
        read access to the spreadsheet.
      </p>
    </div>
  );
}
