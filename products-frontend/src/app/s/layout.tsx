import "./store.css";

/**
 * Merchant-store segment (083). Like `/lp`, its only job is to pull in its own
 * stylesheet, which Next code-splits to this route. The storefront chrome is
 * suppressed here by `ShellGate` — this is the merchant's shop, under his
 * brand, and our navbar would advertise the catalogue he sources from.
 */
export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
