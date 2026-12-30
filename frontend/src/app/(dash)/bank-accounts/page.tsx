"use client";

import { useDashboardUser } from "@/components/shell/DashboardShell";
import { BankAccountsTable } from "@/components/invoices/BankAccountsTable";

/**
 * Finance → Bank Accounts (046).
 *
 *   Merchant | Bank name | Account number | Country | Primary | Actions
 *
 * The "Primary" column IS the payment column — it marks the account an invoice
 * payment is recorded against. One primary per merchant.
 */
export default function BankAccountsPage() {
  const user = useDashboardUser();
  // 127 — an agency adds/edits its merchants' accounts (no delete, no primary).
  if (user?.roleKey === "agency") return <BankAccountsTable scope="agency" />;
  // Same check as the server: anyone else (a merchant on this URL) only ever
  // manages his own accounts, so he must not get the Merchant picker.
  const staff = user?.permissions.includes("wallet.bankAccounts.manage") ?? false;
  return <BankAccountsTable scope={staff ? "admin" : "self"} />;
}
