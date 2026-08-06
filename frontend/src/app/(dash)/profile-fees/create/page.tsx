"use client";

import { ProfileFeeForm } from "@/components/finance/ProfileFeeForm";

/**
 * Add a fee profile — a PAGE, not a dialog.
 *
 * Same rule as /products/create: a dialog is for a form you can finish in one
 * sitting without losing the list behind it. A price list of up to ten billable
 * lines, every one of them a number a client gets invoiced for, is not that —
 * it wants a URL you can return to and send to a colleague.
 *
 * The form is shared with /profile-fees/[id]/edit, so a field added here cannot
 * be missing there.
 */
export default function CreateProfileFeePage() {
  return <ProfileFeeForm />;
}
