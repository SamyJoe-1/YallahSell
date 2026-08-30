"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey } from "@/lib/i18n";

/**
 * The three guarantees — a widget that sits BESIDE the image, in the margin to
 * its left, never over it.
 *
 * COLLAPSED. Three small square icon tiles, stacked, with their RIGHT edge
 * against the image's left edge. A short accent-yellow grip protrudes from the
 * tiles' left-centre — the "there is more here, hover me" hint, raised only at
 * the middle so it reads as a pull-tab, not a full rail.
 *
 * OPEN. A label column unfolds to the LEFT of the tiles. The widget is pinned
 * by its right edge, so the extra width can only push LEFT — away from the
 * picture. The grip travels out with it, like a drawer being pulled. Click a
 * tile and that row's sentence opens as a tooltip to the RIGHT — the one part
 * that deliberately lands over the image, because that is the only direction
 * with room for a readable block. One at a time; Escape or an outside tap
 * closes.
 *
 * VERTICAL. Anchored to the BOTTOM of the left strip. The thumbnail rail fills
 * from the top, so the guarantee widget takes the bottom and the two do not
 * fight for the same space.
 *
 * TWO MODES, TIED TO THE THUMBNAIL RAIL (not the device). ProductGallery
 * measures the gallery container against the SAME breakpoint the rail's CSS
 * uses and passes `insideImage`. When the rail sits BESIDE the stage there is
 * margin to the left, so this is the full widget out there — grip, unfolding
 * labels, tooltip to the right. When the rail OVERLAYS the image there is no
 * such margin, so the widget becomes just the three icon tiles pinned INSIDE
 * the bottom-right corner (clear of the rail and the hidden position dots), and
 * a tap opens that tile's tooltip directly, leftward, back over the image.
 *
 * DESKTOP vs TOUCH (outside mode only). A mouse or pen opens the labels on
 * hover and closes a beat after leaving. A touch with no hover gets a two-step:
 * first tap widens, next tap on a tile opens its tooltip. An outside tap or
 * Escape closes either mode.
 */
const ITEMS: {
  id: string;
  title: MessageKey;
  body: MessageKey;
  icon: React.ReactNode;
}[] = [
  {
    id: "price",
    title: "product.assurePriceShort",
    body: "product.assurePriceBody",
    icon: (
      <>
        <line x1="12" y1="1.5" x2="12" y2="22.5" />
        <path d="M17 5.5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </>
    ),
  },
  {
    id: "returns",
    title: "product.assureReturnsShort",
    body: "product.assureReturnsBody",
    icon: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7" />
        <path d="M3 4v5h5" />
      </>
    ),
  },
  {
    id: "support",
    title: "product.assureSupportShort",
    body: "product.assureSupportBody",
    icon: (
      <>
        <path d="M12 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
        <path d="M5 20.5c1.6-2.8 4-4.2 7-4.2s5.4 1.4 7 4.2" />
      </>
    ),
  },
];

export function Assurance({
  insideImage = false,
  className,
}: {
  /** True when the thumbnail rail is overlaying the image (narrow gallery). The
   *  widget then drops its expand behaviour and sits inside the image as a
   *  plain 3-icon strip. Driven by ProductGallery measuring the SAME breakpoint
   *  the rail's CSS uses — never a device media query. */
  insideImage?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [detail, setDetail] = React.useState<string | null>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const closeTimer = React.useRef<number | undefined>(undefined);

  const shut = React.useCallback(() => {
    setOpen(false);
    setDetail(null);
  }, []);

  const anyOpen = open || detail !== null;
  React.useEffect(() => {
    if (!anyOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) shut();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") shut();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anyOpen, shut]);

  React.useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const cancelClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  };
  const onEnter = (e: React.PointerEvent) => {
    if (insideImage || e.pointerType === "touch") return;
    cancelClose();
    setOpen(true);
  };
  const onLeave = (e: React.PointerEvent) => {
    if (insideImage || e.pointerType === "touch") return;
    cancelClose();
    closeTimer.current = window.setTimeout(shut, 240);
  };

  const activate = (id: string) => {
    // Inside mode: straight to the tooltip. Outside mode: the first press only
    // widens the strip (the "hover" a touch user never got), the next opens it.
    if (!insideImage && !open) {
      setOpen(true);
      return;
    }
    setDetail((d) => (d === id ? null : id));
  };

  const activeBody =
    (insideImage || open) && detail
      ? ITEMS.find((i) => i.id === detail)?.body
      : undefined;

  return (
    <div
      ref={rootRef}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className={cn(
        "absolute z-30 flex items-center",
        insideImage
          ? // Inside mode: bottom corner opposite the overlaying rail (the rail
            // is pinned to the physical left, so this stays physical right in
            // both directions) and above the hidden position dots.
            "bottom-2 right-2"
          : // Outside mode: OUTSIDE the image on the thumbnail side, in the page
            // margin. Explicit ltr/rtl physical classes so it truly flips in
            // Arabic (where the whole gallery mirrors).
            "bottom-3 ltr:right-full ltr:mr-1 rtl:left-full rtl:ml-1",
        className,
      )}
    >
      {/* Tooltip — opens toward the image and grows up from the widget's bottom
          edge. Outside mode: toward the LEADING side (logical, mirrors in
          Arabic). Inside mode: toward the image centre, which is always to the
          widget's physical left there. */}
      <p
        role="tooltip"
        hidden={!activeBody}
        className={cn(
          "absolute bottom-0 w-[184px] rounded-[var(--radius-sm)] border px-2.5 py-2 text-[10.5px] leading-relaxed shadow-[var(--shadow-lg)]",
          // Light: frosted-glass panel. Dark: near-solid black (unchanged).
          "border-black/10 bg-white/85 text-[var(--text-body)] backdrop-blur-lg",
          "dark:border-white/20 dark:bg-black/95 dark:text-white/90 dark:backdrop-blur-none",
          insideImage
            ? "right-full mr-1.5"
            : "ltr:left-full ltr:ml-1.5 rtl:right-full rtl:mr-1.5",
        )}
      >
        {activeBody ? t(activeBody) : ""}
      </p>

      {/* Grip + label column — outside mode only; inside mode has no expand. */}
      {!insideImage && (
        <>
          <span
            aria-hidden="true"
            className="z-10 flex h-10 w-[10px] shrink-0 flex-col items-center justify-center gap-[3px] bg-white/70 shadow-[var(--shadow-sm)] backdrop-blur-lg ltr:rounded-l-[var(--radius-md)] rtl:rounded-r-[var(--radius-md)] dark:bg-white/25 dark:backdrop-blur-none"
          >
            <span className="block h-1 w-1 rounded-full bg-[var(--color-accent-400)]" />
            <span className="block h-1 w-1 rounded-full bg-[var(--color-accent-400)]" />
            <span className="block h-1 w-1 rounded-full bg-[var(--color-accent-400)]" />
          </span>

          <div
            className={cn(
              "flex flex-col justify-center gap-1 overflow-hidden bg-white/70 py-1 backdrop-blur-lg transition-[max-width] duration-200 ease-out dark:bg-black/90 dark:backdrop-blur-none",
              open ? "max-w-[132px]" : "max-w-0",
            )}
          >
            {ITEMS.map((item) => (
              <span
                key={item.id}
                className="flex h-8 items-center whitespace-nowrap px-2 text-[11px] font-bold text-[var(--text-heading)] dark:text-white/90"
              >
                {t(item.title)}
              </span>
            ))}
          </div>
        </>
      )}

      {/* Icon tiles — always. */}
      <div
        className={cn(
          "flex shrink-0 flex-col gap-1 p-1 shadow-[var(--shadow-md)] backdrop-blur-lg",
          // Light: frosted glass. Dark: near-solid black (unchanged).
          "bg-white/70 dark:bg-black/90 dark:shadow-none dark:backdrop-blur-none",
          insideImage
            ? "rounded-[var(--radius-md)]"
            : "ltr:rounded-r-[var(--radius-sm)] rtl:rounded-l-[var(--radius-sm)]",
        )}
      >
        {ITEMS.map((item) => {
          const isDetail = detail === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-expanded={isDetail}
              aria-label={t(item.title)}
              onClick={() => activate(item.id)}
              onFocus={(e) => {
                if (!insideImage && e.currentTarget.matches(":focus-visible")) {
                  setOpen(true);
                }
              }}
              className={cn(
                "grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-sm)] transition-colors",
                "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]",
                isDetail
                  ? "bg-[var(--brand)] text-[var(--text-on-brand)]"
                  : "bg-black/[0.06] text-[var(--color-primary-600)] hover:bg-black/10 dark:bg-white/15 dark:text-[var(--color-primary-400)] dark:hover:bg-white/25",
              )}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                {item.icon}
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
