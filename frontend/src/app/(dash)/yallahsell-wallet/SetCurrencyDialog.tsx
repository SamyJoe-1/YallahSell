"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { fetchCompanyWalletCurrencies } from "@/lib/api/company-wallet";

/** Pick the currency the whole page is shown in. "" = the original ones. */
export function SetCurrencyDialog({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const [codes, setCodes] = React.useState<string[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    fetchCompanyWalletCurrencies().then(
      (c) => !cancelled && setCodes(c),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Modal open onClose={onClose} size="sm" title="Set Currency" loading={!codes && !failed}>
      {failed ? (
        <p className="text-sm text-[var(--text-muted)]">Could not load the currencies.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {["", ...(codes ?? [])].map((c) => (
            <Button
              key={c || "original"}
              size="sm"
              variant={c === value ? "primary" : "outline"}
              aria-pressed={c === value}
              onClick={() => onPick(c)}
            >
              {c || "Original"}
            </Button>
          ))}
        </div>
      )}
    </Modal>
  );
}
