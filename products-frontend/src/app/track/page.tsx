import type { Metadata } from "next";
import { TrackClient } from "./TrackClient";

/**
 * Hidden shipment-tracking page. Reachable only by link: noindex, not in the
 * sitemap, not linked from any navigation, no storefront chrome (see ShellGate).
 */
export const metadata: Metadata = {
  title: "Shipment Tracking",
  robots: { index: false, follow: false, nocache: true },
};

export default function TrackPage() {
  return <TrackClient />;
}
