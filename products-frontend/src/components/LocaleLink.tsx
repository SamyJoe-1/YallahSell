"use client";

import NextLink from "next/link";
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { localizedHref } from "@/lib/routes";

/**
 * `next/link` that keeps the reader in their locale.
 *
 * Components write plain English hrefs (`/product/x`) and this rewrites them to
 * `/ar/...` on Arabic pages. Threading a prefix through every call site instead
 * would be one chance per link to forget, and a forgotten one drops the visitor
 * back into English mid-journey — on a catalog, mid-purchase.
 *
 * Unlocalized paths and external URLs pass through untouched (see `routes.ts`).
 */
export const LocaleLink = React.forwardRef<
  HTMLAnchorElement,
  React.ComponentProps<typeof NextLink>
>(function LocaleLink({ href, ...rest }, ref) {
  const { locale } = useI18n();
  const resolved = typeof href === "string" ? localizedHref(href, locale) : href;
  return <NextLink ref={ref} href={resolved} {...rest} />;
});
