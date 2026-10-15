"use client";

import * as React from "react";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { ErrorState } from "@/components/feedback/ErrorState";
import { useI18n } from "@/lib/i18n";
import { blogStrings } from "./strings";

/**
 * Page-level permission gate for the blog dashboard. UX only — the API
 * enforces the same key on every resolver, so a hand-typed URL still gets
 * nothing it isn't allowed to read.
 */
export function BlogGate({ permission, children }: { permission: string; children: React.ReactNode }) {
  const user = useDashboardUser();
  const { locale } = useI18n();
  if (!user) return null; // shell is still resolving the session
  const perms = user.permissions ?? [];
  if (!perms.includes("blog.access") || !perms.includes(permission)) {
    return <ErrorState code={403} description={blogStrings(locale).forbidden} homeHref="/dashboard/get-started" />;
  }
  return <>{children}</>;
}

export function useBlogStrings() {
  const { locale } = useI18n();
  return blogStrings(locale);
}

export function useCan(permission: string): boolean {
  const user = useDashboardUser();
  return !!user?.permissions?.includes(permission);
}
