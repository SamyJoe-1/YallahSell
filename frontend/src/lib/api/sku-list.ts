import { gql, GraphQLError } from "../graphql";
import { popup } from "../notify";

/**
 * 073 — physical SKUs (one per country + code). Several owner rows
 * (drop-shipping + each Services merchant) share one; its `stock` is the
 * physical total and `unallocated` = total − Σ owners (may be negative).
 */

export interface SkuListOwner {
  skuId: string;
  saleType: "dropshipping" | "wholesale" | string;
  merchantName: string | null;
  variety: string | null;
  countryCode: string;
  stock: number;
  /** False for a seller's own units — never moved by an allocation. */
  editable: boolean;
  active: boolean;
}

export interface SkuListEntry {
  id: string;
  code: string;
  productId: number;
  productTitle: string;
  countryCode: string;
  isDropshipping: boolean;
  isServices: boolean;
  stock: number;
  unallocated: number;
  owners: SkuListOwner[];
}

const FIELDS = `
  id code productId productTitle countryCode isDropshipping isServices stock unallocated
  owners { skuId saleType merchantName variety countryCode stock editable active }`;

export async function fetchSkuLists(args: {
  productId?: number;
  ids?: string[];
  onlyUnallocated?: boolean;
}): Promise<SkuListEntry[]> {
  const res = await gql<{ skuLists: SkuListEntry[] }>(
    `query SkuLists($productId: Int, $ids: [ID!], $onlyUnallocated: Boolean) {
       skuLists(productId: $productId, ids: $ids, onlyUnallocated: $onlyUnallocated) { ${FIELDS} }
     }`,
    args,
    { auth: true },
  );
  return res.skuLists;
}

export async function setSkuListTotal(input: {
  skuListId: string;
  stock: number;
  expectedStock: number;
  expiresAt?: string;
}): Promise<SkuListEntry> {
  const res = await gql<{ skuListSetTotal: SkuListEntry }>(
    `mutation SetTotal($input: SkuListSetTotalInput!) { skuListSetTotal(input: $input) { ${FIELDS} } }`,
    { input },
    { auth: true },
  );
  return res.skuListSetTotal;
}

export interface AllocationItem {
  skuListId: string;
  expectedStock: number;
  moves: Array<{ skuId: string; qty: number; expiresAt?: string }>;
}

export async function allocateSkuLists(
  items: AllocationItem[],
  confirmExcess: boolean,
): Promise<SkuListEntry[]> {
  const res = await gql<{ skuListAllocate: SkuListEntry[] }>(
    `mutation Allocate($input: SkuListAllocateInput!) { skuListAllocate(input: $input) { ${FIELDS} } }`,
    { input: { items, confirmExcess } },
    { auth: true },
  );
  return res.skuListAllocate;
}

/** The server refused because a move goes beyond what is unallocated. */
export function isExcessRefusal(e: unknown): e is GraphQLError {
  return (
    e instanceof GraphQLError &&
    typeof e.details === "object" &&
    e.details !== null &&
    (e.details as { rule?: unknown }).rule === "allocation_excess"
  );
}

/** One owner row's stock typed directly. Refused with `allocation_excess` until confirmed when it changes the physical total. */
export async function setSkuRowStock(input: {
  skuId: string;
  stock: number;
  expectedStock: number;
  /** Public (storefront) stock, set exactly. Omit to let it move with the real stock. */
  virtualStock?: number;
  confirmExcess: boolean;
  expiresAt?: string;
}): Promise<SkuListEntry> {
  const res = await gql<{ skuRowSetStock: SkuListEntry }>(
    `mutation RowStock($input: SkuRowStockInput!) { skuRowSetStock(input: $input) { ${FIELDS} } }`,
    { input },
    { auth: true },
  );
  return res.skuRowSetStock;
}

/**
 * The ONE confirmation for an edit that changes a SKU's physical total — going
 * up or down. Short on purpose: what the total becomes, and the person decides.
 */
export function confirmTotalChange(e: GraphQLError): Promise<boolean> {
  const d = (e.details ?? {}) as { code?: string; newTotal?: number };
  const target = d.code ? `${d.code}: ` : "";
  return popup.confirm({
    type: "warning",
    title: "Change the total stock?",
    message:
      typeof d.newTotal === "number"
        ? `${target}the total stock will be ${d.newTotal}.`
        : "This changes the total stock of the SKU.",
    confirmText: "Confirm",
    cancelText: "Cancel",
    showCancel: true,
  });
}

/** Move ONE owner row to another SKU code (a rename when it is the only owner). */
export async function setSkuRowCode(skuId: string, code: string): Promise<SkuListEntry> {
  const res = await gql<{ skuRowSetCode: SkuListEntry }>(
    `mutation RowCode($input: SkuRowCodeInput!) { skuRowSetCode(input: $input) { ${FIELDS} } }`,
    { input: { skuId, code } },
    { auth: true },
  );
  return res.skuRowSetCode;
}

/** How many physical SKUs have units left to allocate — the Allocate button's badge. */
export async function fetchToAllocateCount(): Promise<number> {
  const res = await gql<{ skuListsToAllocateCount: number }>(
    `query { skuListsToAllocateCount }`,
    {},
    { auth: true },
  );
  return res.skuListsToAllocateCount;
}
