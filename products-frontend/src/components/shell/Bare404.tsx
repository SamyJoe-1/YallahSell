"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

/**
 * The whole 404 screen: a number, one line, Home and Back. No header, footer
 * or menus — the `<style>` hides everything around `<main>` (the store frame's
 * or the root layout's), and only while this page is on screen.
 */
export function Bare404({
  home,
  title,
  homeLabel,
  backLabel,
}: {
  home: string;
  title: string;
  homeLabel: string;
  backLabel: string;
}) {
  const router = useRouter();

  function back() {
    // The Navigation API only counts same-origin entries, so Back can never
    // throw the shopper out to another site; opened directly → home.
    const nav = (window as { navigation?: { canGoBack: boolean } }).navigation;
    if (nav ? nav.canGoBack : window.history.length > 1) router.back();
    else router.push(home);
  }

  const btn = "rounded-full px-7 py-2.5 text-sm font-semibold";
  return (
    <div className="bare-404 flex h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <style>{`body > :not(main):has(~ main .bare-404), body > main:has(.bare-404) ~ *, .st:has(.bare-404) > :not(main) { display: none !important; } .st:has(.bare-404) { padding: 0 !important; min-height: 0 !important; }`}</style>
      <p className="text-7xl font-bold leading-none">404</p>
      <h1 className="text-lg font-bold">{title}</h1>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href={home} className={`${btn} `} style={{ background: "var(--st-btn, #2563ff)", color: "#fff" }}>
          {homeLabel}
        </Link>
        <button type="button" onClick={back} className={`${btn} cursor-pointer border border-current/20`}>
          {backLabel}
        </button>
      </div>
    </div>
  );
}
