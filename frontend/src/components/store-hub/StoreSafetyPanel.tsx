"use client";

import { useDashboardUser } from "@/components/shell/DashboardShell";
import { BlockedPhonesPanel } from "./BlockedPhonesPanel";
import { AbuseBlocksPanel } from "./AbuseBlocksPanel";

/**
 * Staff trust & safety, opened from the Stores table: the platform-wide phone
 * blocklist and the automatic abuse blocks. Reviewers only
 * (`landing-pages.review`) — the API enforces it; this just hides the UI.
 */
export function StoreSafetyPanel() {
  const me = useDashboardUser();
  if (!(me?.permissions ?? []).includes("landing-pages.review")) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <BlockedPhonesPanel platform />
      <AbuseBlocksPanel all />
    </div>
  );
}
