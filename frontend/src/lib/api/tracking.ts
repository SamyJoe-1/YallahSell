import { gql } from "../graphql";

/** Shipment Tracking — the stored QS status flow of one AWB. */

export interface TrackingEvent {
  status: string;
  /** The carrier's own timestamp text, shown as given. */
  at: string;
  reason: string | null;
  proofUrl: string | null;
}

export interface ShipmentTracking {
  awb: string;
  orderId: string;
  currentStatus: string | null;
  updatedAt: string | null;
  syncedAt: string | null;
  /** Null = Refresh is available now. */
  nextRefreshAt: string | null;
  events: TrackingEvent[];
}

const FIELDS = `awb orderId currentStatus updatedAt syncedAt nextRefreshAt
  events { status at reason proofUrl }`;

/** By AWB, or by order id (the order's AWB is resolved server-side). */
export async function fetchShipmentTracking(
  by: { awb: string } | { orderId: string },
): Promise<ShipmentTracking> {
  const r = await gql<{ shipmentTracking: ShipmentTracking }>(
    `query($awb: String, $orderId: ID) { shipmentTracking(awb: $awb, orderId: $orderId) { ${FIELDS} } }`,
    by,
    { auth: true },
  );
  return r.shipmentTracking;
}

/** Staff only (`orders.awbEdit`), order must be in DIP. Returns the saved AWB. */
export async function setOrderAwb(orderId: string, awb: string): Promise<string> {
  const r = await gql<{ setOrderAwb: string }>(
    `mutation($orderId: ID!, $awb: String!) { setOrderAwb(orderId: $orderId, awb: $awb) }`,
    { orderId, awb },
    { auth: true },
  );
  return r.setOrderAwb;
}

export async function refreshShipmentTracking(awb: string): Promise<ShipmentTracking> {
  const r = await gql<{ refreshShipmentTracking: ShipmentTracking }>(
    `mutation($awb: String!) { refreshShipmentTracking(awb: $awb) { ${FIELDS} } }`,
    { awb },
    { auth: true },
  );
  return r.refreshShipmentTracking;
}
