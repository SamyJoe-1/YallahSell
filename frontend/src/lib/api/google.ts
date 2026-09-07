import { gql } from "../graphql";

/**
 * Google account grants for the Sheets integration (048).
 *
 * A user connects a Google account ONCE (the consent screen), and it then
 * appears in `fetchGoogleAccounts` so the next sheet integration can pick it
 * without re-consenting. `getGoogleAuthorizeUrl` returns a ready consent URL —
 * the browser navigates to it directly, because the API is bearer-only and
 * cannot redirect an authenticated request.
 */

export interface GoogleAccount {
  id: string;
  email: string;
  lastUsedAt: string | null;
}

export async function fetchGoogleAccounts(): Promise<GoogleAccount[]> {
  const res = await gql<{ googleAccounts: GoogleAccount[] }>(
    `query GoogleAccounts { googleAccounts { id email lastUsedAt } }`,
    {},
    { auth: true },
  );
  return res.googleAccounts;
}

export async function getGoogleAuthorizeUrl(returnTo: string): Promise<string> {
  const res = await gql<{ googleAuthorizeUrl: string }>(
    `query GoogleAuthorizeUrl($returnTo: String) {
       googleAuthorizeUrl(returnTo: $returnTo)
     }`,
    { returnTo },
    { auth: true },
  );
  return res.googleAuthorizeUrl;
}

export async function disconnectGoogleAccount(id: string): Promise<boolean> {
  const res = await gql<{ disconnectGoogleAccount: boolean }>(
    `mutation DisconnectGoogleAccount($id: ID!) {
       disconnectGoogleAccount(id: $id)
     }`,
    { id },
    { auth: true },
  );
  return res.disconnectGoogleAccount;
}
