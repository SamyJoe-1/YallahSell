import { redirect } from "next/navigation";

/**
 * `/invoices` was renamed to `/wallets` (052) — the page now shows every
 * merchant balance in both directions, not just the ones in debt.
 *
 * This stays as a server redirect rather than being deleted, because
 * `/invoices` is the URL already in the wild (bookmarks, the sidebar link
 * before this change, anything written earlier). One 307, no paint.
 */
export default function InvoicesRedirect() {
  redirect("/wallets");
}
