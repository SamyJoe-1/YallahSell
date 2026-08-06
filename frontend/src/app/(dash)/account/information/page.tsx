"use client";

import * as React from "react";
import { ProfilePage } from "@/components/profile/ProfilePage";

/**
 * MY ACCOUNT — INFORMATION.
 *
 * Editable, except for the handle and the email address: both are locked to
 * their owner and moved only by an admin. See `ProfileInformation` for why, and
 * note that the lock is enforced in `updateMyProfile`, not here.
 */
export default function MyAccountInformationRoute() {
  return <ProfilePage target="me" tab="information" />;
}
