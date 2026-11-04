"use client";

import { useSelectedLayoutSegments } from "next/navigation";

/**
 * 104 — LANDING-PAGE MODE. When the store has it on, a product page
 * (`/p/<slug>`) is the standalone one-page landing page: no store header, no
 * footer, no cart — the store chrome steps aside. Everywhere else (home,
 * categories) the store looks exactly as usual.
 *
 * A client gate because the store LAYOUT renders the chrome and a layout
 * cannot see which child route is active on the server; the segment hook can,
 * on the server render too, so there is no flash.
 */
export function StoreChrome({
  landingMode,
  children,
}: {
  landingMode: boolean;
  children: React.ReactNode;
}) {
  const first = useSelectedLayoutSegments()[0];
  if (landingMode && first === "p") return null;
  return <>{children}</>;
}
