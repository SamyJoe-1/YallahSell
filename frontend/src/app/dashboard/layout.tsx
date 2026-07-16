import type { Metadata } from "next";
import { DashboardShell } from "@/components/shell/DashboardShell";

export const metadata: Metadata = {
  title: "Dashboard",
};

/** Every /dashboard/* page renders inside the shell (sidebar + navbar). */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
