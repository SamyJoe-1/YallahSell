import type { Metadata } from "next";
import { DashboardShell } from "@/components/shell/DashboardShell";
import { QueryParkScript } from "@/components/shell/QueryParkScript";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

/** Every /dashboard/* page renders inside the shell (sidebar + navbar). */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <QueryParkScript />
      <DashboardShell>{children}</DashboardShell>
    </>
  );
}
