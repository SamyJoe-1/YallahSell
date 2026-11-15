import { gql } from "../graphql";

/**
 * The profile page's data access — one module for both audiences.
 *
 * `/users/42` and `/account` render the SAME components over the SAME shape;
 * only the query differs (`userProfile(userId:)` vs `myProfile`). Keeping both
 * here means the field list is written once, so a field added to the page
 * cannot arrive on one route and not the other.
 */

export interface ProfileSocial {
  /** Registry key — `website`, `instagram`, … The UI maps it to an icon. */
  platform: string;
  label: string;
  url: string;
}

export interface UserProfile {
  id: string;
  username: string;
  /** Null for a viewer without `users.viewPii`, resolved server-side. */
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  avatar?: string | null;
  /** The cover image. Null ⇒ the UI draws the generated cover for this handle. */
  banner?: string | null;
  countryCode?: string | null;
  timezone?: string | null;
  storeName?: string | null;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  twoFactorEmail: boolean;
  roleNames: string[];
  socials: ProfileSocial[];
  createdAt: string;
  isSelf: boolean;
  /** False ⇒ the Information tab renders read-only. Decided by the server. */
  canEdit: boolean;
  /** False ⇒ username and email are readonly even to the account holder. */
  canEditIdentity: boolean;
}

export interface SocialPlatformOption {
  key: string;
  label: string;
  /** Hosts the API will accept. Rendered as the field's hint. */
  hosts: string[];
}

export interface SaveProfileInput {
  userId?: string;
  firstName: string;
  lastName: string;
  /** Raw local part when `phoneDialCode` is sent; the server normalizes. */
  phone?: string;
  phoneDialCode?: string;
  avatar?: string;
  banner?: string;
  countryCode?: string;
  timezone?: string;
  storeName?: string;
  username?: string;
  email?: string;
  twoFactorEmail?: boolean;
  socials?: Array<{ platform: string; url: string }>;
}

const PROFILE_FIELDS = `
  id username firstName lastName email phone avatar banner countryCode timezone storeName
  status emailVerified phoneVerified twoFactorEmail roleNames createdAt
  isSelf canEdit canEditIdentity
  socials { platform label url }`;

/** Someone else's profile. Requires `users.view`. */
export async function fetchUserProfile(userId: string): Promise<UserProfile> {
  const res = await gql<{ userProfile: UserProfile }>(
    `query UserProfile($userId: ID!) {
       userProfile(userId: $userId) { ${PROFILE_FIELDS} }
     }`,
    { userId },
    { auth: true },
  );
  return res.userProfile;
}

/** One's own. Requires nothing beyond being signed in. */
export async function fetchMyProfile(): Promise<UserProfile> {
  const res = await gql<{ myProfile: UserProfile }>(
    `query MyProfile { myProfile { ${PROFILE_FIELDS} } }`,
    {},
    { auth: true },
  );
  return res.myProfile;
}

/**
 * The platform list comes FROM THE SERVER, which is also what validates the
 * writes. A hardcoded copy here would mean adding a network in two files and
 * shipping a form field the API rejects.
 */
export async function fetchSocialPlatforms(): Promise<SocialPlatformOption[]> {
  const res = await gql<{ socialPlatforms: SocialPlatformOption[] }>(
    `query SocialPlatforms { socialPlatforms { key label hosts } }`,
    {},
    { auth: true },
  );
  return res.socialPlatforms;
}

/**
 * Save the Information tab.
 *
 * `self` picks the mutation, and it is not a convenience: `updateMyProfile`
 * ignores any user id and drops `username`/`email` unless the caller holds
 * `users.manage`. Routing a self-save through the admin mutation would demand
 * a permission a merchant does not have, for their own account.
 */
export async function saveProfile(
  input: SaveProfileInput,
  self: boolean,
): Promise<string> {
  if (self) {
    const res = await gql<{ updateMyProfile: string }>(
      `mutation UpdateMyProfile($input: SaveProfileInput!) {
         updateMyProfile(input: $input)
       }`,
      { input: { ...input, userId: undefined } },
      { auth: true },
    );
    return res.updateMyProfile;
  }
  const res = await gql<{ adminSaveUserProfile: string }>(
    `mutation AdminSaveUserProfile($input: SaveProfileInput!) {
       adminSaveUserProfile(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.adminSaveUserProfile;
}
