"use client";

import Link from "next/link";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PlatformSettingsCard } from "@/components/dashboard/PlatformSettingsCard";
import { useDashboardUser } from "@/components/shell/DashboardShell";

export default function DashboardPage() {
  // Auth guard + me() live in the shell (dashboard/layout.tsx).
  const user = useDashboardUser();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardBody className="space-y-5">
          <div>
            <CardTitle>Welcome, {user?.firstName} 👋</CardTitle>
            <CardDescription>
              This is a placeholder dashboard. Signed in as {user?.email} · role{" "}
              <strong>{user?.roleKey}</strong> · status {user?.status}.
            </CardDescription>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Your permissions ({user?.permissions.length})</p>
            <div className="flex flex-wrap gap-2">
              {user?.permissions.map((p) => (
                <span
                  key={p}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-medium"
                >
                  {p}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button>Primary action</Button>
            <Button variant="accent">Accent CTA</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
          </div>
        </CardBody>
      </Card>

      {user?.permissions.includes("settings.manage") && <PlatformSettingsCard />}

      {user?.permissions.includes("logs.view") && (
        <Card>
          <CardBody className="flex items-center justify-between gap-4">
            <div>
              <CardTitle>Performance logs</CardTitle>
              <CardDescription>
                Browse every page view and API operation with per-query SQL timings.
              </CardDescription>
            </div>
            <Link href="/dashboard/perf-logs">
              <Button variant="outline" size="sm">
                Open
              </Button>
            </Link>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
