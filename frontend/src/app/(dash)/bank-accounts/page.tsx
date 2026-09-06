"use client";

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
  return <BankAccountsTable scope="admin" />;
}
