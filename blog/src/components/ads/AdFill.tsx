"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { pickWeighted } from "@/lib/ads";
import { send } from "@/lib/beacon";

interface Creative {
  id: number;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string;
  alt: string;
  weight: number;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const noopSubscribe = () => () => undefined;

let adsenseRequested = false;
function loadAdsense(client: string): void {
  if (adsenseRequested) return;
  adsenseRequested = true;
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  s.crossOrigin = "anonymous";
  document.head.appendChild(s);
}

/** Calls `fn` once when ≥50% of `el` has been visible for 1s (IAB viewable). */
function onViewable(el: Element, fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const io = new IntersectionObserver(
    ([e]) => {
      if (e.intersectionRatio >= 0.5) {
        timer ??= setTimeout(() => {
          fn();
          io.disconnect();
        }, 1000);
      } else if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
    { threshold: [0, 0.5, 1] },
  );
  io.observe(el);
  return () => {
    io.disconnect();
    if (timer) clearTimeout(timer);
  };
}

export function AdFill({
  slot,
  provider,
  adsenseClient,
  adsenseSlotId,
  creatives,
  sponsoredLabel,
}: {
  slot: string;
  provider: "direct" | "adsense";
  adsenseClient: string | null;
  adsenseSlotId: string | null;
  creatives: Creative[];
  sponsoredLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Direct: a fresh weighted pick per view of a static page. The server
  // snapshot is null, so hydration matches the HTML, then the client value
  // takes over — no setState-in-effect cascade.
  const clientPick = useMemo(
    () => (provider === "direct" ? pickWeighted(creatives) : null),
    [provider, creatives],
  );
  const pick = useSyncExternalStore(noopSubscribe, () => clientPick, () => null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (provider === "direct") {
      if (!pick) return;
      return onViewable(el, () => send({ t: "adi", k: slot, c: pick.id }));
    }
    // AdSense: load the library only when a slot gets near the viewport.
    const near = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || !adsenseClient) return;
        near.disconnect();
        loadAdsense(adsenseClient);
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          /* blocked or duplicate push */
        }
      },
      { rootMargin: "400px 0px" },
    );
    near.observe(el);
    const stop = onViewable(el, () => send({ t: "adi", k: slot, c: 0 }));
    return () => {
      near.disconnect();
      stop();
    };
  }, [provider, pick, slot, adsenseClient]);

  if (provider === "adsense") {
    return (
      <div ref={ref} className="h-full w-full">
        <ins
          className="adsbygoogle"
          style={{ display: "block", width: "100%", height: "100%" }}
          data-ad-client={adsenseClient ?? undefined}
          data-ad-slot={adsenseSlotId ?? undefined}
          data-full-width-responsive="false"
        />
      </div>
    );
  }

  return (
    <div ref={ref} className="h-full w-full">
      {pick && (
        <a
          href={pick.linkUrl}
          target="_blank"
          rel="sponsored noopener"
          onClick={() => send({ t: "adc", k: slot, c: pick.id })}
          className="relative block h-full w-full overflow-hidden rounded-xl"
          aria-label={`${sponsoredLabel}: ${pick.alt}`}
        >
          <picture>
            {pick.mobileImageUrl && <source media="(max-width: 767px)" srcSet={pick.mobileImageUrl} />}
            {/* exact-size creative, no optimizer hop */}
            <img src={pick.imageUrl} alt={pick.alt} className="h-full w-full object-contain" loading="lazy" decoding="async" />
          </picture>
        </a>
      )}
    </div>
  );
}
