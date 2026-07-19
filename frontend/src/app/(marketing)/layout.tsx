import { MarketingShell } from "@/components/marketing/MarketingShell";

export default function MarketingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {/* Scroll-reveal needs JS to un-hide content; without it, show everything. */}
      <noscript>
        <style>{`.mk-reveal{opacity:1;transform:none}`}</style>
      </noscript>
      <MarketingShell>{children}</MarketingShell>
    </>
  );
}
