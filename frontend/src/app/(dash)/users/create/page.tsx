"use client";

import { UserForm } from "../UserForm";

/**
 * Add a user — a PAGE, not a dialog.
 *
 * Same rule /products/create and /profile-fees/create already follow: a modal
 * is for a form you can finish in one sitting without losing the list behind
 * it. Identity, contact, status, a primary-role pointer and a membership matrix
 * over every role in the system is not that — and getting the roles wrong is a
 * permissions incident, not a typo.
 *
 * The form is shared with /users/[id]/edit, so a field added here cannot be
 * missing there.
 */
export default function CreateUserPage() {
  return <UserForm />;
}
