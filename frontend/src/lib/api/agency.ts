import { gql } from "../graphql";
import { toAbsolute } from "./media";

/** Staff view of an account's agency settings (`/users/[id]/affiliate`). */
export interface AgencyProfile {
  userId: string;
  isAgency: boolean;
  active: boolean;
  billingOnAgency: boolean;
  logoPath: string | null;
  contactDial: string | null;
  contactPhone: string | null;
  memberCount: number;
  code: string | null;
  maxMembers: number;
}

export interface AgencyMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

export interface AgencyMemberPage {
  items: AgencyMember[];
  total: number;
}

export interface AgencyAttachResult {
  changed: number;
  skipped: string[];
}

export interface AgencyBranding {
  name: string;
  logoUrl: string | null;
}

export interface AgencyContact {
  name: string;
  dial: string | null;
  phone: string | null;
}

const PROFILE_FIELDS = `userId isAgency active billingOnAgency logoPath
  contactDial contactPhone memberCount code maxMembers`;

export async function fetchAgencyProfile(userId: string): Promise<AgencyProfile> {
  const res = await gql<{ agencyProfile: AgencyProfile }>(
    `query AgencyProfile($userId: ID!) { agencyProfile(userId: $userId) { ${PROFILE_FIELDS} } }`,
    { userId },
    { auth: true },
  );
  return res.agencyProfile;
}

export async function enableAgency(userId: string): Promise<AgencyProfile> {
  const res = await gql<{ enableAgency: AgencyProfile }>(
    `mutation EnableAgency($userId: ID!) { enableAgency(userId: $userId) { ${PROFILE_FIELDS} } }`,
    { userId },
    { auth: true },
  );
  return res.enableAgency;
}

export async function disableAgency(userId: string): Promise<AgencyProfile> {
  const res = await gql<{ disableAgency: AgencyProfile }>(
    `mutation DisableAgency($userId: ID!) { disableAgency(userId: $userId) { ${PROFILE_FIELDS} } }`,
    { userId },
    { auth: true },
  );
  return res.disableAgency;
}

export interface AgencySettingsInput {
  userId: string;
  billingOnAgency: boolean;
  logoPath?: string | null;
  contactDial?: string | null;
  contactPhone?: string | null;
}

export async function saveAgencySettings(
  input: AgencySettingsInput,
): Promise<AgencyProfile> {
  const res = await gql<{ saveAgencySettings: AgencyProfile }>(
    `mutation SaveAgencySettings($input: AgencySettingsInput!) {
       saveAgencySettings(input: $input) { ${PROFILE_FIELDS} }
     }`,
    { input },
    { auth: true },
  );
  return res.saveAgencySettings;
}

export async function fetchAgencyMembers(
  agencyId: string,
  search: string | null,
  page = 1,
  pageSize = 20,
): Promise<AgencyMemberPage> {
  const res = await gql<{ agencyMembers: AgencyMemberPage }>(
    `query AgencyMembers($agencyId: ID!, $search: String, $page: Int, $pageSize: Int) {
       agencyMembers(agencyId: $agencyId, search: $search, page: $page, pageSize: $pageSize) {
         total items { id name email phone }
       }
     }`,
    { agencyId, search, page, pageSize },
    { auth: true },
  );
  return res.agencyMembers;
}

export async function fetchAttachableMerchants(
  search: string | null,
): Promise<AgencyMember[]> {
  const res = await gql<{ agencyAttachableMerchants: AgencyMemberPage }>(
    `query AgencyAttachable($search: String) {
       agencyAttachableMerchants(search: $search) { total items { id name email phone } }
     }`,
    { search },
    { auth: true },
  );
  return res.agencyAttachableMerchants.items;
}

export async function attachAgencyMerchants(
  agencyId: string,
  userIds: string[],
): Promise<AgencyAttachResult> {
  const res = await gql<{ attachAgencyMerchants: AgencyAttachResult }>(
    `mutation AttachAgencyMerchants($input: AgencyMembersInput!) {
       attachAgencyMerchants(input: $input) { changed skipped }
     }`,
    { input: { agencyId, userIds } },
    { auth: true },
  );
  return res.attachAgencyMerchants;
}

export async function detachAgencyMerchants(
  agencyId: string,
  userIds: string[],
): Promise<AgencyAttachResult> {
  const res = await gql<{ detachAgencyMerchants: AgencyAttachResult }>(
    `mutation DetachAgencyMerchants($input: AgencyMembersInput!) {
       detachAgencyMerchants(input: $input) { changed skipped }
     }`,
    { input: { agencyId, userIds } },
    { auth: true },
  );
  return res.detachAgencyMerchants;
}

const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Staff-only. Returns the stored `/uploads/agency-logos/…` path. */
export async function uploadAgencyLogo(file: File): Promise<string> {
  if (!LOGO_TYPES.includes(file.type)) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size > LOGO_MAX_BYTES) throw new Error("The logo must be 2MB or smaller.");
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("Could not read the file."));
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.readAsDataURL(file);
  });
  const res = await gql<{ uploadAgencyLogo: { url: string } }>(
    `mutation UploadAgencyLogo($input: UploadAgencyLogoInput!) {
       uploadAgencyLogo(input: $input) { url }
     }`,
    { input: { filename: file.name, contentType: file.type, data } },
    { auth: true },
  );
  return res.uploadAgencyLogo.url;
}

export function agencyLogoHref(path: string | null): string | null {
  return path ? toAbsolute(path) : null;
}

/** Public — used by the branded auth pages (server components too). */
export async function fetchAgencyBranding(code: string): Promise<AgencyBranding | null> {
  try {
    const res = await gql<{ agencyBranding: AgencyBranding | null }>(
      `query AgencyBranding($code: String!) { agencyBranding(code: $code) { name logoUrl } }`,
      { code },
    );
    return res.agencyBranding;
  } catch (e) {
    console.error("[agencyBranding] lookup failed for code", code, e);
    return null;
  }
}

export async function fetchMyAgencyContact(): Promise<AgencyContact | null> {
  const res = await gql<{ myAgencyContact: AgencyContact | null }>(
    `query MyAgencyContact { myAgencyContact { name dial phone } }`,
    {},
    { auth: true },
  );
  return res.myAgencyContact;
}

/** The staff agency picker on the fee-profile / margin-profile forms. */
export interface AgencyOption {
  id: string;
  label: string;
}

export async function fetchAgencyOptions(): Promise<AgencyOption[]> {
  const res = await gql<{ agencyOptions: AgencyOption[] }>(
    `query AgencyOptions { agencyOptions { id label } }`,
    {},
    { auth: true },
  );
  return res.agencyOptions;
}
