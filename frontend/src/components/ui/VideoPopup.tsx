"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { useOptionalI18n } from "@/lib/i18n";

const DELAY_MS = 1000;

/**
 * A tutorial video that pops up one second after `videoId` is given.
 *
 * With `onceKey` it shows on the first visit from this device only
 * (localStorage). Without it, once per video for as long as this is mounted.
 */
export function VideoPopup({
  videoId,
  onceKey,
}: {
  videoId?: string;
  onceKey?: string;
}) {
  const locale = useOptionalI18n()?.locale;
  const [openId, setOpenId] = React.useState<string | null>(null);
  const shown = React.useRef(new Set<string>());
  const close = React.useCallback(() => setOpenId(null), []);

  React.useEffect(() => {
    if (!videoId || shown.current.has(videoId)) return;
    const storageKey = onceKey ? `video-seen:${onceKey}` : null;
    // Storage can throw (blocked site data); then the video just shows again.
    try {
      if (storageKey && localStorage.getItem(storageKey)) return;
    } catch {}
    const timer = window.setTimeout(() => {
      shown.current.add(videoId);
      // Marked when it actually appears, so leaving within the second does not count.
      try {
        if (storageKey) localStorage.setItem(storageKey, "1");
      } catch {}
      setOpenId(videoId);
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [videoId, onceKey]);

  return (
    <Modal
      open={openId !== null && openId === videoId}
      onClose={close}
      title={locale === "ar" ? "شاهد طريقة الاستخدام" : "Watch how it works"}
      size="lg"
      centered
    >
      <iframe
        className="aspect-video w-full rounded-[var(--radius-md)]"
        src={`https://www.youtube-nocookie.com/embed/${openId}?autoplay=1&rel=0`}
        title="YouTube video"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </Modal>
  );
}
