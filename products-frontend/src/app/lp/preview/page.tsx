import type { Metadata } from "next";
import { LandingPreview } from "@/components/landing/LandingPreview";
import { storePreviewOrigins } from "@/lib/store.preview";

/**
 * `/lp/preview` — the frame the dashboard's product editor draws its live
 * landing-page preview in. Static shell; the page document arrives over
 * postMessage (see `LandingPreview`). Never indexed, never linked. The slug
 * `preview` is reserved on the API, so no landing page can claim this path.
 */
export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
};

export default function LandingPreviewPage() {
  return <LandingPreview allowedOrigins={storePreviewOrigins()} />;
}
