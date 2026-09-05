"use client";

import * as React from "react";
import "./globals.css";
import { ErrorState } from "@/components/feedback/ErrorState";

/**
 * Root error boundary — catches failures in the root layout itself, so it
 * runs OUTSIDE every provider and must render its own <html>/<body>. Kept
 * dependency-free: no i18n, no data, no context. Restores the saved theme
 * before paint so a dark-mode user never gets a white flash.
 */
const themeInit = `(function(){try{var m=document.cookie.match(/(?:^|; )cs-theme=([^;]*)/);var t=m?decodeURIComponent(m[1]):localStorage.getItem('cs-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-full bg-[var(--surface-page)]" suppressHydrationWarning>
        <ErrorState code={500} reset={reset} />
      </body>
    </html>
  );
}
