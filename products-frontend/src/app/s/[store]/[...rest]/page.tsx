import { notFound } from "next/navigation";

/** Any other URL under a store → the store's own 404, not the platform's. */
export default function StoreUnknownPath() {
  notFound();
}
