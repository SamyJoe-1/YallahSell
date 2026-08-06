"use client";

import * as React from "react";
import { ProfilePage } from "@/components/profile/ProfilePage";

/**
 * MY ACCOUNT — the signed-in user's own profile, preview tab.
 *
 * A separate ROUTE from `/users/[id]` rather than a redirect to one, because
 * `/users/*` is gated by `users.view` — the grant for reading the staff
 * directory, which a merchant does not hold and should not need in order to
 * see their own page. The target is resolved from the token, so this URL is
 * the same for everyone and carries no id to tamper with.
 */
export default function MyAccountRoute() {
  return <ProfilePage target="me" tab="preview" />;
}
