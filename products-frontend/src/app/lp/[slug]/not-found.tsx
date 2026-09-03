import Link from "next/link";
import { SITE } from "@/lib/site";

/**
 * An unknown or unpublished landing page.
 *
 * Deliberately says nothing about WHY. `fetchLandingPage` returns null for a
 * slug that never existed and for a merchant's unpublished draft alike, and
 * this page must not distinguish them — otherwise the 404 becomes an oracle
 * for probing which drafts a competitor has in flight.
 *
 * No merchant branding either: there is no merchant to brand it with. The only
 * link out goes to the platform, because a customer who landed here followed a
 * dead ad and has nowhere else to be sent.
 */
export default function LandingNotFound() {
  return (
    <div className="lp">
      <div className="lp-wrap" style={{ paddingTop: 64, paddingBottom: 64 }}>
        <div className="lp-card" style={{ padding: 24, textAlign: "center" }}>
          <h1 className="lp-title" style={{ marginBottom: 8 }}>
            This offer is no longer available
          </h1>
          <p style={{ color: "var(--lp-ink-3)", fontSize: 13.5, marginBottom: 20 }}>
            هذا العرض لم يعد متاحاً
          </p>
          <Link href={SITE.mainUrl} className="lp-submit" style={{ textDecoration: "none" }}>
            YallahSell
          </Link>
        </div>
      </div>
    </div>
  );
}
