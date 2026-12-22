import * as React from "react";
import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { SantaHat, WinterScene } from "@/components/festive/decor";
import { FestiveSnow } from "@/components/festive/FestiveSnow";
import { FestiveMotionToggle } from "@/components/festive/YearCountdown";
import { FESTIVE } from "@/lib/festive";

/**
 * Shared chrome for every auth screen: ambient spotlight background, logo
 * top-left, light/dark toggle top-right, a bottom skyline so the page feels
 * like a contained surface, and the form card centered in the viewport.
 */
export function AuthShell({
  children,
  brand,
}: {
  children: React.ReactNode;
  /** Agency branding (127): logo centered at the top of the form card. */
  brand?: { name: string; logoUrl: string | null } | null;
}) {
  return (
    <div className="cs-spotlight relative flex min-h-dvh flex-col">
      <header className="relative z-10 flex items-center justify-between px-6 py-5 sm:px-10">
        <Link
          href="/"
          aria-label="YallahSell — home"
          className="relative rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <Logo priority />
          {FESTIVE && <SantaHat className="-left-3 -top-2 w-9" />}
        </Link>
        {FESTIVE ? (
          <div className="flex items-center gap-2">
            <FestiveMotionToggle locale="en" />
            <ThemeToggle />
          </div>
        ) : (
          <ThemeToggle />
        )}
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          {brand?.logoUrl ? (
            <div className="mb-4 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- remote API origin, fixed box */}
              <img
                src={brand.logoUrl}
                alt={brand.name}
                className="h-20 w-auto max-w-[240px] object-contain"
              />
            </div>
          ) : null}
          {children}
        </div>
      </main>

      {/* Bottom skyline — static shapes anchoring the layout. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-40 overflow-hidden"
      >
        <svg
          className="absolute bottom-0 h-full w-full text-primary-600/10 dark:text-primary-300/10"
          viewBox="0 0 1440 200"
          preserveAspectRatio="none"
          fill="currentColor"
        >
          <path d="M0 200V120c80-10 120 20 200 20s140-40 240-40 160 30 260 30 180-40 300-40 240 40 440 20v90H0Z" />
        </svg>
        <svg
          className="absolute bottom-0 h-3/4 w-full text-primary-700/10 dark:text-primary-400/10"
          viewBox="0 0 1440 200"
          preserveAspectRatio="none"
          fill="currentColor"
        >
          <path d="M0 200V150c120 15 200-25 340-25s220 35 380 35 220-30 360-30 260 25 360 15v80H0Z" />
        </svg>
        {FESTIVE && <WinterScene className="!absolute inset-x-0 bottom-0" />}
      </div>
      {FESTIVE && <FestiveSnow className="z-[5]" />}
    </div>
  );
}
