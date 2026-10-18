"use client";

import NextLink from "next/link";
import * as React from "react";
import { useI18n } from "@/lib/i18n-core";
import { localizedHref } from "@/lib/marketing/routes";

/**
 * `next/link` that keeps the reader in their locale.
 *
 * Every marketing component writes plain English hrefs (`/about`,
 * `/services/sourcing`) and this rewrites them to `/ar/...` when the page is
 * Arabic. The alternative — threading a locale prefix through 25 call sites —
 * is 25 chances to forget one, and a forgotten one silently drops the visitor
 * back into English mid-journey.
 *
 * Only whitelisted marketing paths are rewritten (see `routes.ts`): `/login`,
 * `/register`, external URLs and `#hash` links pass through untouched, because
 * those pages have no Arabic twin and prefixing them would 404.
 */
export const LocaleLink = React.forwardRef<
  HTMLAnchorElement,
  React.ComponentProps<typeof NextLink>
>(function LocaleLink({ href, ...rest }, ref) {
  const { locale } = useI18n();
  const resolved = typeof href === "string" ? localizedHref(href, locale) : href;
  return <NextLink ref={ref} href={resolved} {...rest} />;
});
