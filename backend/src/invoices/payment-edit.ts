/** How long after approval an admin may still edit a withdrawal / payment. */
export const PAYMENT_EDIT_WINDOW_DAYS = 7;

/** The moment a payment stops being editable, or null when it never started. */
export function paymentEditDeadline(since: Date): Date {
  return new Date(since.getTime() + PAYMENT_EDIT_WINDOW_DAYS * 86_400_000);
}
