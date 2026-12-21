"use client";

import { PlatformSettingsCard } from "@/components/dashboard/PlatformSettingsCard";
import { InHouseMerchantsCard } from "@/components/dashboard/InHouseMerchantsCard";
import { CatalogOrderCard } from "@/components/dashboard/CatalogOrderCard";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";

/**
 * Settings — first child of the sidebar's "Settings" toggler.
 *
 * The platform flags used to live on the dashboard home page, where they were
 * the only thing on it that wasn't a placeholder. They are a super-admin
 * operations control, not a landing-page widget: a page whose job is to greet a
 * merchant and route them into a service has no business carrying a switch that
 * turns on stack traces platform-wide.
 *
 * The permission is enforced by the API on both the query and the mutation;
 * this check only decides whether to render a control the user cannot use.
 */
export default function SettingsPage() {
  const user = useDashboardUser();
  const canManage = user?.permissions.includes("settings.manage") ?? false;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[var(--text-heading)]">Settings</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Platform-wide configuration. Changes here affect every user.
        </p>
      </div>

      {canManage ? (
        <>
          <PlatformSettingsCard />
          <InHouseMerchantsCard />
          <CatalogOrderCard />
        </>
      ) : (
        <Card>
          <CardBody className="space-y-1">
            <CardTitle>Nothing to configure</CardTitle>
            <CardDescription>
              Your role doesn&apos;t include platform settings. Ask an administrator if you
              need access.
            </CardDescription>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
