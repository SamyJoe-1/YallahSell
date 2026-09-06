"use client";

import { BankAccountsTable } from "@/components/invoices/BankAccountsTable";

/**
 * Merchant → Invoices → Bank Accounts (046). Same table as the admin page with
 * the Merchant column dropped; the server scopes every read and write to the
 * caller.
 */
export default function MyBankAccountsPage() {
  return <BankAccountsTable scope="self" />;
}
