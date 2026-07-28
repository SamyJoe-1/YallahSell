import { gql } from "../graphql";

/**
 * Admin writes.
 *
 * Every one of these is called from a dialog that is ALREADY on screen — the
 * mutation never gates the dialog opening. See components/ui/Modal.tsx.
 */

export interface UpdateCountryInput {
  id: number;
  exchangeRate?: string;
  active?: boolean;
  deliveryFee?: string;
  callcenterFee?: string;
}

/**
 * Rates and money go up as STRINGS.
 *
 * `<input type="number">` gives a JS number, and a number is a double. Sending
 * 3.75 as a double and writing it into a DECIMAL(16,6) that the whole pricing
 * chain reads is how a rate becomes 3.7499999999999996. The field value is
 * already a string in the DOM — it just must not be parsed on the way out.
 */
export async function updateCountry(input: UpdateCountryInput): Promise<void> {
  await gql<{ adminUpdateCountry: boolean }>(
    `mutation UpdateCountry($input: UpdateCountryInput!) {
       adminUpdateCountry(input: $input)
     }`,
    { input },
    { auth: true },
  );
}

export interface UpsertLaneInput {
  fromCountryId: number;
  toCountryId: number;
  dispatchMinDays: number;
  dispatchMaxDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
  active: boolean;
}

export async function upsertLane(input: UpsertLaneInput): Promise<number> {
  const res = await gql<{ adminUpsertLane: number }>(
    `mutation UpsertLane($input: UpsertLaneInput!) {
       adminUpsertLane(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.adminUpsertLane;
}

export async function deleteLane(id: number): Promise<void> {
  await gql<{ adminDeleteLane: boolean }>(
    `mutation DeleteLane($id: Int!) { adminDeleteLane(id: $id) }`,
    { id },
    { auth: true },
  );
}

export async function deleteRole(id: string): Promise<void> {
  await gql<{ adminDeleteRole: boolean }>(
    `mutation DeleteRole($id: ID!) { adminDeleteRole(id: $id) }`,
    { id },
    { auth: true },
  );
}

export async function deletePermission(id: string): Promise<void> {
  await gql<{ adminDeletePermission: boolean }>(
    `mutation DeletePermission($id: ID!) { adminDeletePermission(id: $id) }`,
    { id },
    { auth: true },
  );
}

export async function setUserRoles(input: {
  userId: string;
  roleIds: string[];
  primaryRoleId?: string;
}): Promise<void> {
  await gql<{ adminSetUserRoles: boolean }>(
    `mutation SetUserRoles($input: SetUserRolesInput!) {
       adminSetUserRoles(input: $input)
     }`,
    { input },
    { auth: true },
  );
}
