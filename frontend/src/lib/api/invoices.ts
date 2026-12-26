import { gql } from "../graphql";
import { toAbsolute } from "./media";
import type { PageInfo, TablePage } from "@/components/table/types";

/**
 * Finance → Invoices & Bank Accounts (046).
 *
 * A services-only merchant never earns — every settled order is a fee against
 * him, so his wallet's Withdrawn Balance runs BELOW ZERO. That negative figure
 * is his "invoice": money he owes the platform. These endpoints list it, record
 * payments against it, and manage the bank accounts payments run through.
 *
 * EVERY money field is a decimal STRING end to end. Never `Number()` it.
 */

export type InvoicePaymentStatus = "pending" | "approved" | "rejected";
export type InvoicePaymentSource = "admin" | "merchant";
/** 052 — `invoice` = he owes us (he pays); `withdrawal` = we owe him (he draws). */
export type InvoiceDirection = "invoice" | "withdrawal";

export interface InvoicePaymentRow {
  id: string;
  userId: string;
  userLabel: string | null;
  direction: InvoiceDirection;
  bankAccountId: string | null;
  bankLabel: string | null;
  amountSrc: string;
  currencyCode: string;
  amountBase: string;
  /** `/uploads/invoice-proofs/…` — relative; use `proofHref()` to display. */
  proofUrl: string | null;
  status: InvoicePaymentStatus;
  source: InvoicePaymentSource;
  note: string | null;
  decidedByLabel: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface MerchantInvoiceRow {
  userId: string;
  userLabel: string | null;
  direction: InvoiceDirection;
  bankAccountId: string | null;
  bankLabel: string | null;
  /** Balance magnitude in the wallet currency — always positive. */
  amountSrc: string;
  currencyCode: string;
  /** Balance magnitude in USD — always positive. */
  amountBase: string;
  /** Signed `withdrawn_base` in USD (negative = owes the platform). */
  balanceBase: string;
  openRequest: InvoicePaymentRow | null;
}

export interface MyInvoice {
  direction: InvoiceDirection;
  amountSrc: string;
  currencyCode: string;
  amountBase: string;
  /** Local-per-USD rate the server divides by ('1' for USD). */
  blendedRate?: string | null;
  /** 143 — held by staff, in `currencyCode`. Null = no hold. */
  holdSrc?: string | null;
  /** 144 — staff's comment on the hold. */
  holdNote?: string | null;
  /** Smallest withdrawal he may request, in `currencyCode` and in USD. */
  minSrc?: string | null;
  minBase?: string | null;
  openRequest: InvoicePaymentRow | null;
}

/** 133 — one user-named account detail. The first one is the headline. */
export interface BankField {
  key: string;
  value: string;
}

export interface BankAccountRow {
  id: string;
  userId: string;
  userLabel: string | null;
  bankName: string;
  fields: BankField[];
  holderName: string | null;
  countryName: string | null;
  countryCode: string | null;
  isPrimary: boolean;
  createdAt: string;
}

export interface BankAccountOption {
  id: string;
  label: string;
  isPrimary: boolean;
}

/** Relative proof path → absolute URL for a link / preview. */
export function proofHref(path: string | null): string | null {
  return path ? toAbsolute(path) : null;
}

const PAYMENT_FIELDS = `
  id userId userLabel direction bankAccountId bankLabel
  amountSrc currencyCode amountBase proofUrl status source note
  decidedByLabel decidedAt createdAt
`;

// ── Admin: the Invoices table ───────────────────────────────────────────────

/** 127 — the agency's read-only Wallets page (only its own merchants). */
export function fetchAgencyMerchantInvoices(
  q: URLSearchParams,
): Promise<TablePage<MerchantInvoiceRow>> {
  return gql<{
    agencyMerchantInvoices: { rows: MerchantInvoiceRow[]; pageInfo: PageInfo };
  }>(
    `query AgencyMerchantInvoices($page: Int, $perPage: Int, $search: String, $dir: SortDir) {
       agencyMerchantInvoices(page: $page, perPage: $perPage, search: $search, dir: $dir) {
         rows {
           userId userLabel direction bankAccountId bankLabel
           amountSrc currencyCode amountBase balanceBase
           openRequest { ${PAYMENT_FIELDS} }
         }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
    },
    { auth: true },
  ).then((r) => r.agencyMerchantInvoices);
}

export function fetchMerchantInvoices(
  q: URLSearchParams,
): Promise<TablePage<MerchantInvoiceRow>> {
  return gql<{
    merchantInvoices: { rows: MerchantInvoiceRow[]; pageInfo: PageInfo };
  }>(
    `query MerchantInvoices($page: Int, $perPage: Int, $search: String, $dir: SortDir) {
       merchantInvoices(page: $page, perPage: $perPage, search: $search, dir: $dir) {
         rows {
           userId userLabel direction bankAccountId bankLabel
           amountSrc currencyCode amountBase balanceBase
           openRequest { ${PAYMENT_FIELDS} }
         }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
    },
    { auth: true },
  ).then((r) => r.merchantInvoices);
}

// ── Merchant: my own invoice ───────────────────────────────────────────────

export function fetchMyInvoice(): Promise<MyInvoice | null> {
  return gql<{ myInvoice: MyInvoice | null }>(
    `query MyInvoice {
       myInvoice {
         direction amountSrc currencyCode amountBase holdSrc holdNote
         openRequest { ${PAYMENT_FIELDS} }
       }
     }`,
    {},
    { auth: true },
  ).then((r) => r.myInvoice);
}

/** 052 — the caller's positive balance available to withdraw, or null. */
export function fetchMyWithdrawable(): Promise<MyInvoice | null> {
  return gql<{ myWithdrawable: MyInvoice | null }>(
    `query MyWithdrawable {
       myWithdrawable {
         direction amountSrc currencyCode amountBase blendedRate holdSrc holdNote minSrc minBase
         openRequest { ${PAYMENT_FIELDS} }
       }
     }`,
    {},
    { auth: true },
  ).then((r) => r.myWithdrawable);
}

// ── Payment history ────────────────────────────────────────────────────────

export function fetchInvoicePayments(
  q: URLSearchParams,
): Promise<TablePage<InvoicePaymentRow>> {
  return gql<{
    invoicePayments: { rows: InvoicePaymentRow[]; pageInfo: PageInfo };
  }>(
    `query InvoicePayments($page: Int, $perPage: Int, $dir: SortDir, $userId: ID, $status: InvoicePaymentStatus) {
       invoicePayments(page: $page, perPage: $perPage, dir: $dir, userId: $userId, status: $status) {
         rows { ${PAYMENT_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
      userId: q.get("userId") || undefined,
      status: q.get("status") || undefined,
    },
    { auth: true },
  ).then((r) => r.invoicePayments);
}

// ── Bank accounts ──────────────────────────────────────────────────────────

export function fetchBankAccounts(
  q: URLSearchParams,
): Promise<TablePage<BankAccountRow>> {
  return gql<{
    merchantBankAccounts: { rows: BankAccountRow[]; pageInfo: PageInfo };
  }>(
    `query MerchantBankAccounts($page: Int, $perPage: Int, $search: String, $dir: SortDir, $userId: ID) {
       merchantBankAccounts(page: $page, perPage: $perPage, search: $search, dir: $dir, userId: $userId) {
         rows {
           id userId userLabel bankName fields { key value } holderName
           countryName countryCode isPrimary createdAt
         }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
      userId: q.get("userId") || undefined,
    },
    { auth: true },
  ).then((r) => r.merchantBankAccounts);
}

export function fetchBankAccountOptions(
  userId?: string | null,
): Promise<BankAccountOption[]> {
  return gql<{ bankAccountOptions: BankAccountOption[] }>(
    `query BankAccountOptions($userId: ID) {
       bankAccountOptions(userId: $userId) { id label isPrimary }
     }`,
    { userId: userId ?? null },
    { auth: true },
  ).then((r) => r.bankAccountOptions);
}

// ── Mutations ──────────────────────────────────────────────────────────────

export function recordInvoicePayment(input: {
  userId: string;
  amountSrc: string;
  bankAccountId?: string | null;
  proofPath?: string | null;
  note?: string | null;
}): Promise<InvoicePaymentRow> {
  return gql<{ recordInvoicePayment: InvoicePaymentRow }>(
    `mutation RecordInvoicePayment($input: RecordInvoicePaymentInput!) {
       recordInvoicePayment(input: $input) { ${PAYMENT_FIELDS} }
     }`,
    { input },
    { auth: true },
  ).then((r) => r.recordInvoicePayment);
}

export function requestInvoicePayment(input: {
  amountSrc: string;
  bankAccountId?: string | null;
  /** 052 — required: the merchant always attaches his transfer receipt. */
  proofPath: string;
  note?: string | null;
}): Promise<InvoicePaymentRow> {
  return gql<{ requestInvoicePayment: InvoicePaymentRow }>(
    `mutation RequestInvoicePayment($input: RequestInvoicePaymentInput!) {
       requestInvoicePayment(input: $input) { ${PAYMENT_FIELDS} }
     }`,
    { input },
    { auth: true },
  ).then((r) => r.requestInvoicePayment);
}

/** 052 — merchant requests a cash-out of his positive balance. No proof — the platform pays. */
export function requestWithdrawal(input: {
  amountSrc: string;
  bankAccountId?: string | null;
  proofPath?: string | null;
  note?: string | null;
}): Promise<InvoicePaymentRow> {
  return gql<{ requestWithdrawal: InvoicePaymentRow }>(
    `mutation RequestWithdrawal($input: RequestInvoicePaymentInput!) {
       requestWithdrawal(input: $input) { ${PAYMENT_FIELDS} }
     }`,
    { input },
    { auth: true },
  ).then((r) => r.requestWithdrawal);
}

/**
 * 052 — zero every merchant wallet. Irreversible. Returns the count affected.
 * No longer surfaced as a button on `/wallets` (replaced by the per-row /
 * bulk "Reset wallet" action, see `resetWallet`) — kept for any other caller.
 */
export function resetWallets(): Promise<number> {
  return gql<{ resetWallets: number }>(
    `mutation ResetWallets { resetWallets }`,
    {},
    { auth: true },
  ).then((r) => r.resetWallets);
}

/**
 * 052 — zero ONE merchant's wallet (both directions) + pending bucket.
 * Irreversible. Returns `false` when the wallet was already zero (not an
 * error). Same `wallet.reset` grant as the fleet-wide reset.
 */
export function resetWallet(userId: string): Promise<boolean> {
  return gql<{ resetWallet: boolean }>(
    `mutation ResetWallet($userId: ID!) { resetWallet(userId: $userId) }`,
    { userId },
    { auth: true },
  ).then((r) => r.resetWallet);
}

export function decideInvoicePayment(input: {
  id: string;
  decision: "approve" | "reject";
  note?: string | null;
  /** Sender's receipt — the platform's, when approving a withdrawal. Optional. */
  proofPath?: string | null;
}): Promise<InvoicePaymentRow> {
  return gql<{ decideInvoicePayment: InvoicePaymentRow }>(
    `mutation DecideInvoicePayment($input: DecideInvoicePaymentInput!) {
       decideInvoicePayment(input: $input) { ${PAYMENT_FIELDS} }
     }`,
    { input },
    { auth: true },
  ).then((r) => r.decideInvoicePayment);
}

/**
 * Edit an approved withdrawal / payment (≤ 7 days). The server rejects the old
 * one, backs its balance move out and applies these figures as a fresh payment,
 * all in one transaction. `reason` is mandatory.
 */
export function editInvoicePayment(input: {
  id: string;
  amountSrc: string;
  direction?: "withdrawal" | "invoice";
  bankAccountId?: string | null;
  proofPath?: string | null;
  note?: string | null;
  reason: string;
}): Promise<InvoicePaymentRow> {
  return gql<{ editInvoicePayment: InvoicePaymentRow }>(
    `mutation EditInvoicePayment($input: EditInvoicePaymentInput!) {
       editInvoicePayment(input: $input) { ${PAYMENT_FIELDS} }
     }`,
    { input },
    { auth: true },
  ).then((r) => r.editInvoicePayment);
}

export function saveBankAccount(input: {
  id?: string;
  userId?: string;
  bankName: string;
  fields: BankField[];
  holderName?: string | null;
  /** ISO-3166 alpha-2 from the world list — not a `countries` id. */
  countryCode?: string | null;
  isPrimary: boolean;
}): Promise<string> {
  return gql<{ saveMerchantBankAccount: string }>(
    `mutation SaveMerchantBankAccount($input: BankAccountInput!) {
       saveMerchantBankAccount(input: $input)
     }`,
    { input },
    { auth: true },
  ).then((r) => r.saveMerchantBankAccount);
}

export function deleteBankAccount(id: string): Promise<boolean> {
  return gql<{ deleteMerchantBankAccount: boolean }>(
    `mutation DeleteMerchantBankAccount($id: ID!) { deleteMerchantBankAccount(id: $id) }`,
    { id },
    { auth: true },
  ).then((r) => r.deleteMerchantBankAccount);
}

export function setPrimaryBankAccount(id: string): Promise<boolean> {
  return gql<{ setPrimaryBankAccount: boolean }>(
    `mutation SetPrimaryBankAccount($id: ID!) { setPrimaryBankAccount(id: $id) }`,
    { id },
    { auth: true },
  ).then((r) => r.setPrimaryBankAccount);
}

// ── Formatting ─────────────────────────────────────────────────────────────

/** A decimal string in an arbitrary currency: `1,200.00 EGP` / `1,200.00 USD`. */
export function formatAmount(
  value: string | null | undefined,
  currency: string,
): string {
  if (value == null || value === "") return "—";
  const neg = value.trimStart().startsWith("-");
  const [whole, frac = "00"] = value.replace("-", "").split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${grouped}.${(frac + "00").slice(0, 2)} ${currency}`;
}

export const INVOICE_STATUS_TONE: Record<
  InvoicePaymentStatus,
  "success" | "warning" | "danger"
> = { approved: "success", pending: "warning", rejected: "danger" };
