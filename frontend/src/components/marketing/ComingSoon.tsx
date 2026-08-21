"use client";

import { LocaleLink as Link } from "@/components/marketing/LocaleLink";
import { SITE } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { Button } from "@/components/ui/Button";
import { TelegramIcon, ArrowEndIcon } from "@/components/marketing/icons";
import { Reveal } from "@/components/marketing/Reveal";

/** Placeholder body for pages that are intentionally not built yet. */
export function ComingSoon({ pageTitle }: { pageTitle: string }) {
  const c = useMarketing();

  return (
    <section
      aria-labelledby="soon-title"
      className="cs-spotlight flex min-h-[60vh] items-center"
    >
      <div className="mk-container flex flex-col items-center gap-6 py-20 text-center">
        <Reveal>
          <p className="mk-kicker">{pageTitle}</p>
        </Reveal>
        <Reveal delay={80}>
          <h1 id="soon-title" className="mk-title !text-[clamp(2rem,1.4rem+3vw,3.2rem)]">
            {c.comingSoon.title}
          </h1>
        </Reveal>
        <Reveal delay={140}>
          <p className="mk-sub">{c.comingSoon.body}</p>
        </Reveal>
        <Reveal delay={220} className="flex flex-wrap items-center justify-center gap-3">
          <a href={SITE.telegram} target="_blank" rel="noopener noreferrer">
            <Button variant="primary" size="lg">
              <TelegramIcon className="h-4.5 w-4.5" />
              {c.nav.community}
            </Button>
          </a>
          <Link href="/">
            <Button variant="outline" size="lg">
              {c.comingSoon.back}
              <ArrowEndIcon className="h-4 w-4" />
            </Button>
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
