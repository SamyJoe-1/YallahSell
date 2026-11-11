import { gql } from "../graphql";
import { downloadUrl } from "../api-url";
import { authStore } from "../auth-store";
import type { OrderType } from "./orders";

/**
 * Order intake — the create form and the bulk-import wizard.
 *
 * Mirrors `backend/src/orders/order-intake.models.ts`. Kept out of
 * `api/orders.ts`, which is already 900 lines about orders that EXIST.
 */

/* ══════════════════════════════════════════════════════════════════════════
 * SINGLE ORDER
 * ══════════════════════════════════════════════════════════════════════════ */

export interface FeeProfileOption {
  id: number;
  name: string;
  isPublic: boolean;
  inventory: boolean;
  payment: boolean;
}

/**
 * Fee profiles for a (type, country) pair.
 *
 * Empty for drop-shipping, which is billed by us and takes no profile — the
 * form hides the field rather than rendering an empty select.
 */
export function fetchFeeProfiles(
  type: OrderType,
  countryId: number,
): Promise<FeeProfileOption[]> {
  return gql<{ orderFeeProfiles: FeeProfileOption[] }>(
    `query OrderFeeProfiles($type: OrderType!, $countryId: Int!) {
       orderFeeProfiles(type: $type, countryId: $countryId) {
         id name isPublic inventory payment
       }
     }`,
    { type, countryId },
    { auth: true },
  ).then((r) => r.orderFeeProfiles);
}

/** Country + operation a profile belongs to; null when the id doesn't exist. */
export function fetchColdFeeProfile(): Promise<{
  id: number;
  countryId: number;
  operation: OrderType;
  coldName: string | null;
} | null> {
  return gql<{
    coldOrderFeeProfile: {
      id: number;
      countryId: number;
      operation: OrderType;
      coldName: string | null;
    } | null;
  }>(
    `query ColdOrderFeeProfile { coldOrderFeeProfile { id countryId operation coldName } }`,
    {},
    { auth: true },
  ).then((r) => r.coldOrderFeeProfile);
}

/** First in-house merchant (Cold Orders preset); gated on orders.create only. */
export function fetchColdMerchant(): Promise<{ id: string; label: string } | null> {
  return gql<{ coldOrderMerchant: { id: string; label: string } | null }>(
    `query ColdOrderMerchant { coldOrderMerchant { id label } }`,
    {},
    { auth: true },
  ).then((r) => r.coldOrderMerchant);
}

export interface CreateOrderPayload {
  type: OrderType;
  merchantId: string;
  countryId: number;
  feeProfileId?: number | null;
  /** 098 — optional private drop-shipping profile (drop_shipping only). */
  dropProfileId?: number | null;
  clientName: string;
  phoneCode: string;
  phone: string;
  cityId?: string | null;
  areaId?: string | null;
  lat?: string | null;
  lng?: string | null;
  address?: string | null;
  nationalAddress?: string | null;
}

export interface CreatedOrder {
  id: string;
}

export function createOrder(input: CreateOrderPayload): Promise<CreatedOrder> {
  return gql<{ createOrder: CreatedOrder }>(
    `mutation CreateOrder($input: CreateOrderInputGql!) {
       createOrder(input: $input) { id }
     }`,
    { input },
    { auth: true },
  ).then((r) => r.createOrder);
}

/* ══════════════════════════════════════════════════════════════════════════
 * BULK IMPORT
 * ══════════════════════════════════════════════════════════════════════════ */

/** One column of the template, published by the server so we cannot drift. */
export interface ImportColumn {
  key: string;
  label: string;
  required: boolean;
  hint: string;
  /** Header fragments the auto-mapper scores the operator's headers against. */
  aliases: string[];
}

export function fetchImportColumns(): Promise<ImportColumn[]> {
  return gql<{ orderImportColumns: ImportColumn[] }>(
    `query OrderImportColumns {
       orderImportColumns { key label required hint aliases }
     }`,
    {},
    { auth: true },
  ).then((r) => r.orderImportColumns);
}

export interface ImportScope {
  type: OrderType;
  merchantId: string;
  countryId: number;
  feeProfileId?: number | null;
  /** 098 — optional private drop-shipping profile (drop_shipping only). */
  dropProfileId?: number | null;
}

export interface PlannedRow {
  row: number;
  groupKey: string;
  phoneE164: string | null;
  error: string | null;
}

export interface ImportPlan {
  totalRows: number;
  groupCount: number;
  rows: PlannedRow[];
}

/**
 * PHASE 1 — grouping.
 *
 * ▲ ONLY THE PHONE AND THE REFERENCE GO UP. Not the addresses, not the names.
 *   The whole file is planned in an ~80KB body with no customer detail in it,
 *   and the server answers with which order each row belongs to.
 *
 *   The client cannot do this grouping itself: the same customer is
 *   "+966 50 123 4567" on one row and "0501234567" on the next, and only
 *   `phone.ts` on the server decides they are one person. A second copy of that
 *   rule in the browser is how `clients.phone_e164` — which is UNIQUE —
 *   acquires two rows for one human.
 */
export function planImport(
  scope: ImportScope,
  rows: Array<{ row: number; mobile: string; reference?: string | null }>,
): Promise<ImportPlan> {
  return gql<{ planOrderImport: ImportPlan }>(
    `mutation PlanOrderImport($input: PlanOrderImportInput!) {
       planOrderImport(input: $input) {
         totalRows groupCount
         rows { row groupKey phoneE164 error }
       }
     }`,
    { input: { scope, rows } },
    { auth: true },
  ).then((r) => r.planOrderImport);
}

export interface ImportRow {
  row: number;
  product: string;
  name: string;
  mobile: string;
  address: string;
  quantity: string;
  codAmount: string;
  reference?: string | null;
  city?: string | null;
  area?: string | null;
  note?: string | null;
  lat?: string | null;
  lng?: string | null;
  nationalAddress?: string | null;
}

export interface ImportGroup {
  key: string;
  rows: ImportRow[];
}

export interface ImportOutcome {
  row: number;
  groupKey: string;
  ok: boolean;
  reason: string | null;
  message: string | null;
  orderId: string | null;
  clientName: string;
  phone: string;
  products: string;
}

export interface ImportChunkResult {
  created: number;
  skipped: number;
  outcomes: ImportOutcome[];
  importedPhones: string[];
}

/**
 * PHASE 2 — write one chunk of WHOLE groups.
 *
 * `seenPhones` carries the phones earlier chunks imported, so the in-file
 * duplicate check survives a chunk boundary with no server-side session:
 * nothing to expire, nothing lost when Redis blinks, nothing to clean up when
 * the tab is closed mid-import.
 */
export function importOrderChunk(
  scope: ImportScope,
  groups: ImportGroup[],
  seenPhones: string[],
): Promise<ImportChunkResult> {
  return gql<{ importOrders: ImportChunkResult }>(
    `mutation ImportOrders($input: ImportOrdersInput!) {
       importOrders(input: $input) {
         created skipped importedPhones
         outcomes {
           row groupKey ok reason message
           orderId clientName phone products
         }
       }
     }`,
    { input: { scope, groups, seenPhones } },
    { auth: true },
  ).then((r) => r.importOrders);
}

/* ══════════════════════════════════════════════════════════════════════════
 * FILES — the three REST endpoints
 * ══════════════════════════════════════════════════════════════════════════ */

export interface ParsedSheetRow {
  sheetRow: number;
  cells: string[];
}

export interface ParsedSheet {
  headers: string[];
  rows: ParsedSheetRow[];
  totalRows: number;
  truncated: boolean;
}

/**
 * Upload the workbook and get back a grid of strings.
 *
 * Sent as a RAW BODY, not multipart: one file and no other fields, so
 * multipart would only add a dependency on the server. The filename rides in
 * `?name=` because that — not `Content-Type` — is what the server picks the
 * parser from; browsers report .xlsx as anything from the correct OOXML type to
 * `application/octet-stream` depending on the OS.
 *
 * `onProgress` is wired to a real XHR upload event rather than `fetch`, which
 * still cannot report request-body progress. A 2,000-row file uploads in a
 * blink on an office line and takes visible seconds on a phone tether — the
 * bar is for the second case, and it must not be a lie in the first.
 */
export function parseSheet(
  file: File,
  onProgress?: (fraction: number) => void,
  /** Another sheet door (Products ▸ Bulk actions) — same wire format. */
  endpoint: { path: string; query?: string } = { path: "/orders/import/parse" },
): Promise<ParsedSheet> {
  return new Promise<ParsedSheet>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `${downloadUrl(endpoint.path)}?name=${encodeURIComponent(file.name)}${endpoint.query ? `&${endpoint.query}` : ""}`,
    );
    xhr.setRequestHeader("Authorization", `Bearer ${authStore.access ?? ""}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.responseType = "json";

    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(e.loaded / e.total);
      };
    }

    xhr.onload = () => {
      const body: unknown = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as ParsedSheet);
        return;
      }
      // The API's structured envelope — `{ message }` for a bad file, and the
      // generic sentence for anything else. Never the raw status.
      const message =
        (body as { message?: string } | null)?.message ??
        (xhr.status === 403
          ? "You do not have permission to import orders."
          : "That file could not be read.");
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error("Unable to reach the server."));
    xhr.send(file);
  });
}

/** The blank template with worked example rows. */
export function downloadTemplate(): Promise<void> {
  return fetchWorkbook("/orders/import/template", "GET");
}

export interface ReportLine {
  row: number;
  status: string;
  orderId: string;
  clientName: string;
  phone: string;
  products: string;
  reason: string;
  detail: string;
}

/**
 * The import report.
 *
 * The rows go BACK UP because an import is not a stored entity — the wizard is
 * already holding every outcome (it renders them), and persisting a report
 * nobody may ever download would mean a table, a TTL and a cleanup job for a
 * file with a lifetime of about ninety seconds.
 */
export function downloadReport(rows: ReportLine[]): Promise<void> {
  return fetchWorkbook("/orders/import/report", "POST", { rows });
}

/**
 * Both downloads are AUTHENTICATED, so neither can be a plain `<a href>` — the
 * browser would send it without the bearer token and get a 401. Fetch with the
 * token, then hand the blob to a synthetic link.
 */
async function fetchWorkbook(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
): Promise<void> {
  const res = await fetch(downloadUrl(path), {
    method,
    headers: {
      Authorization: `Bearer ${authStore.access ?? ""}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new Error(detail?.message ?? "The file could not be generated.");
  }

  const blob = await res.blob();
  // The server names the file in Content-Disposition; fall back rather than
  // parsing that header for a value we already know the shape of.
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ??
    "orders.xlsx";
  a.click();
  URL.revokeObjectURL(url);
}
