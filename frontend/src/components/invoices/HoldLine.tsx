import { formatAmount, type MyInvoice } from "@/lib/api/invoices";

/** 143/144 — what staff hold on my balance, and why. Nothing without a hold. */
export function HoldLine({ data }: { data: MyInvoice }) {
  if (!data.holdSrc) return null;
  return (
    <p className="mt-1 break-words text-xs text-[var(--color-warning)]">
      <span className="font-semibold tabular-nums">
        {formatAmount(data.holdSrc, data.currencyCode)} on hold
        {data.holdNote && ": "}
      </span>
      {data.holdNote && <bdi>{data.holdNote}</bdi>}
    </p>
  );
}
