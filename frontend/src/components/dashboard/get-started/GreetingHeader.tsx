"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { greetingKeyForHour, greetingText, type GreetingKey } from "@/lib/dashboard/get-started";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/**
 * Time-of-day greeting.
 *
 * Resolved on the CLIENT, after mount, and never during render. The server and
 * the browser are different machines in different timezones: a greeting
 * computed during SSR says "Good morning" in the HTML and "Good evening" after
 * hydration for anyone far enough east, which React reports as a hydration
 * mismatch and the user sees as a flicker. Rendering the name first and folding
 * the greeting in on mount is correct at every longitude.
 *
 * It also re-checks on an interval, so a dashboard left open across 17:00
 * doesn't keep insisting it's the afternoon.
 */
function useGreeting(): GreetingKey | null {
  const [key, setKey] = React.useState<GreetingKey | null>(null);

  React.useEffect(() => {
    const read = () => setKey(greetingKeyForHour(new Date().getHours()));
    read();
    // Ten minutes is enough resolution for a boundary that moves once every
    // few hours, and cheap enough to be invisible.
    const id = setInterval(read, 10 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  return key;
}

export function GreetingHeader() {
  const { locale, t } = useI18n();
  const user = useDashboardUser();
  const greeting = useGreeting();

  return (
    <header>
      <h1 className="text-[22px] font-extrabold leading-tight tracking-tight text-[var(--text-heading)] sm:text-[27px]">
        {/* Before the clock is read, the line is just the name — never a
            default greeting that would visibly swap a moment later. */}
        {/* Arabic uses its own comma (U+060C). A Latin "," after Arabic text
            is the kind of detail that quietly marks a page as translated
            rather than written. */}
        {greeting && (
          <span className="cs-fade-in">
            {greetingText(greeting, locale)}
            {locale === "ar" ? "، " : ", "}
          </span>
        )}
        <span
          className="bg-clip-text text-transparent"
          style={{ backgroundImage: "var(--brand-grad)" }}
        >
          {user?.firstName}
        </span>
        <span aria-hidden> 👋</span>
      </h1>
      <p className="mt-1.5 text-[13.5px] text-[var(--text-muted)]">{t("gs.welcomeSub")}</p>
    </header>
  );
}
