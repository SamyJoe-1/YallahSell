import type { Metadata } from "next";

/**
 * Print documents (wallet transaction slips, …). A bare page — no dashboard
 * shell — laid out for A4 and opened in its own tab. Private to the signed-in
 * user, so never indexed.
 */
export const metadata: Metadata = {
  title: "Print",
  robots: { index: false, follow: false },
};

export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
