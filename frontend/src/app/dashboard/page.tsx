"use client";

import * as React from "react";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { me, logout, type AuthUser } from "@/lib/api/auth";
import { authStore } from "@/lib/auth-store";
import { PlatformSettingsCard } from "@/components/dashboard/PlatformSettingsCard";

export default function DashboardPage() {
  const router = useAppRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!authStore.isAuthenticated) {
      router.replace("/login");
      return;
    }
    me()
      .then(setUser)
      .catch(() => router.replace("/login"))
      .finally(() => setLoading(false));
  }, [router]);

  const onLogout = async () => {
    await logout();
    router.replace("/login");
  };

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center text-[var(--text-muted)]">Loading…</div>
    );
  }

  return (
    <div className="cs-spotlight min-h-dvh">
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        <Logo />
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Button variant="outline" size="sm" onClick={onLogout}>
            Sign out
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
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
      </main>
    </div>
  );
}
