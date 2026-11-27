import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";

/** Agency subscriptions (131). Money is received outside the platform: a claim, not a wallet move. */

export type ChargeStatus = "due" | "submitted" | "paid" | "rejected" | "void";

export interface SubscriptionCharge {
  id: string;
  subscriptionId: string;
  periodFrom: string;
  periodTo: string;
  amountSrc: string;
  currencyCode: string;
  amountBase: string;
  status: ChargeStatus;
  payNote: string | null;
  proofPath: string | null;
  submittedAt: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
}

export interface AgencySubscription {
  id: string;
  agencyId: string;
  agencyLabel: string | null;
  label: string;
  period: "monthly" | "yearly" | "manual";
  amountSrc: string;
  currencyCode: string;
  countryId: number;
  amountBase: string;
  startsAt: string;
  expiresAt: string;
  status: "active" | "closed";
  closeNote: string | null;
  /** Clock-derived on the server, per request. */
  daysLeft: number;
  expired: boolean;
  canPay: boolean;
  openCharge: SubscriptionCharge | null;
}

const CHARGE = `id subscriptionId periodFrom periodTo amountSrc currencyCode amountBase status
  payNote proofPath submittedAt decisionNote decidedAt`;
const SUB = `id agencyId agencyLabel label period amountSrc currencyCode countryId amountBase
  startsAt expiresAt status closeNote daysLeft expired canPay openCharge { ${CHARGE} }`;

export async function fetchAgencySubscriptions(
  q: URLSearchParams,
): Promise<TablePage<AgencySubscription>> {
  const res = await gql<{ agencySubscriptions: { rows: AgencySubscription[]; pageInfo: PageInfo } }>(
    `query AgencySubscriptions($page: Int, $perPage: Int, $agencyId: ID, $status: String,
                               $expiring: Boolean, $awaitingDecision: Boolean) {
       agencySubscriptions(page: $page, perPage: $perPage, agencyId: $agencyId, status: $status,
                           expiring: $expiring, awaitingDecision: $awaitingDecision) {
         rows { ${SUB} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      agencyId: q.get("agencyId") || undefined,
      status: q.get("status") || undefined,
      expiring: q.get("expiring") === "true" ? true : undefined,
      awaitingDecision: q.get("awaitingDecision") === "true" ? true : undefined,
    },
    { auth: true },
  );
  return res.agencySubscriptions;
}

export interface SaveSubscriptionInput {
  id?: string;
  agencyId: string;
  label: string;
  period: "monthly" | "yearly" | "manual";
  amountSrc: string;
  countryId: number;
  startsAt: string;
  expiresAt?: string | null;
}

export async function saveAgencySubscription(input: SaveSubscriptionInput): Promise<string> {
  const res = await gql<{ saveAgencySubscription: string }>(
    `mutation SaveAgencySubscription($input: SaveAgencySubscriptionInput!) { saveAgencySubscription(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.saveAgencySubscription;
}

export async function closeAgencySubscription(id: string, note: string | null): Promise<void> {
  await gql<{ closeAgencySubscription: boolean }>(
    `mutation CloseAgencySubscription($id: ID!, $note: String) { closeAgencySubscription(id: $id, note: $note) }`,
    { id, note },
    { auth: true },
  );
}

export async function decideSubscriptionCharge(input: {
  chargeId: string;
  approve: boolean;
  note?: string | null;
  newExpiresAt?: string | null;
}): Promise<SubscriptionCharge> {
  const res = await gql<{ decideSubscriptionCharge: SubscriptionCharge }>(
    `mutation DecideSubscriptionCharge($input: DecideSubscriptionChargeInput!) {
       decideSubscriptionCharge(input: $input) { ${CHARGE} }
     }`,
    { input },
    { auth: true },
  );
  return res.decideSubscriptionCharge;
}

export async function recordSubscriptionPayment(
  subscriptionId: string,
  note: string | null,
  newExpiresAt: string | null,
): Promise<void> {
  await gql<{ recordSubscriptionPayment: boolean }>(
    `mutation RecordSubscriptionPayment($subscriptionId: ID!, $note: String, $newExpiresAt: String) {
       recordSubscriptionPayment(subscriptionId: $subscriptionId, note: $note, newExpiresAt: $newExpiresAt)
     }`,
    { subscriptionId, note, newExpiresAt },
    { auth: true },
  );
}

export async function fetchSubscriptionHistory(
  subscriptionId: string,
): Promise<SubscriptionCharge[]> {
  const res = await gql<{ agencySubscriptionHistory: { rows: SubscriptionCharge[] } }>(
    `query AgencySubscriptionHistory($subscriptionId: ID!) {
       agencySubscriptionHistory(subscriptionId: $subscriptionId, perPage: 100) { rows { ${CHARGE} } }
     }`,
    { subscriptionId },
    { auth: true },
  );
  return res.agencySubscriptionHistory.rows;
}

// ── agency side ─────────────────────────────────────────────────────────────

export async function fetchMySubscription(): Promise<AgencySubscription | null> {
  const res = await gql<{ mySubscription: AgencySubscription | null }>(
    `query MySubscription { mySubscription { ${SUB} } }`,
    {},
    { auth: true },
  );
  return res.mySubscription;
}

export async function fetchMySubscriptionHistory(): Promise<SubscriptionCharge[]> {
  const res = await gql<{ mySubscriptionHistory: { rows: SubscriptionCharge[] } }>(
    `query MySubscriptionHistory { mySubscriptionHistory(perPage: 100) { rows { ${CHARGE} } } }`,
    {},
    { auth: true },
  );
  return res.mySubscriptionHistory.rows;
}

export async function submitSubscriptionPayment(input: {
  note?: string | null;
  proofPath?: string | null;
}): Promise<SubscriptionCharge> {
  const res = await gql<{ submitSubscriptionPayment: SubscriptionCharge }>(
    `mutation SubmitSubscriptionPayment($input: SubmitSubscriptionPaymentInput!) {
       submitSubscriptionPayment(input: $input) { ${CHARGE} }
     }`,
    { input },
    { auth: true },
  );
  return res.submitSubscriptionPayment;
}
