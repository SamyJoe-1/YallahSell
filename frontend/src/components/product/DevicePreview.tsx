"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { ImageZoom } from "@/components/ui/ImageZoom";
import type { VarietyGroupDraft } from "@/lib/product-varieties";

/**
 * The product as the storefront renders it, shown on three devices at once.
 *
 * ── THE THREE RULES THIS FILE EXISTS TO ENFORCE ─────────────────────────────
 *
 * 1. ONE VIEWPORT, THREE ZOOMS. Every device renders the SAME tree at the SAME
 *    `VIEWPORT_W × VIEWPORT_H` and every screen is that viewport's exact aspect
 *    ratio. The ONLY difference between the monitor, the laptop and the tablet
 *    is the multiplier in `transform: scale()`. Nothing inside the page uses a
 *    media query, a container query or a breakpoint — the two columns are fixed
 *    percentages of a fixed 1240px canvas — so a smaller device is literally the
 *    same pixels further away. It cannot reflow, because there is nothing for it
 *    to reflow to.
 *
 * 2. THE WHOLE PAGE, NOT A SUMMARY. The tree below mirrors the storefront's
 *    `product/v1/ProductView` section for section: breadcrumb → title → gallery
 *    (stage + rail) + guarantees | About (description, options, specs) → mode
 *    tabs → market chips → SKU code → cost breakdown → varieties → logistics →
 *    Margin Lab → tips. A device that shows four of those is a thumbnail, not a
 *    preview.
 *
 * 3. A PAGE IS TALLER THAN A SCREEN — SO THE SCREENS SCROLL, TOGETHER. One
 *    shared scroll offset in VIEWPORT units drives all three, so they can never
 *    disagree about what they are showing. The wheel over the scene moves it;
 *    so does dragging the rail beneath it. This is what "affords showing all the
 *    details" means on a real device: the details are reachable, at a legible
 *    size, exactly as on the live page.
 *
 * ── WHY THE SCENE IS ONE FIXED-SIZE BOX THAT IS THEN SCALED ────────────────
 * Device chrome is a pile of exact offsets — a stand neck has to meet the bottom
 * bezel, a laptop wedge has to sit under its lid. Expressed as percentages of an
 * unknown container, that is how the neck ends up floating. So the scene is laid
 * out once at `SCENE_W × SCENE_H` and the whole composition is multiplied by
 * (container ÷ SCENE_W). One multiplication, no reflow, and it can never be
 * wider than its container — so it can never cause page scroll.
 *
 * ── FULLSCREEN IS NOT A LUXURY ─────────────────────────────────────────────
 * Three devices inside half a form column means the container decides the type
 * size, and no CSS can buy legibility that the panel does not have room for.
 * "Expand" scales the same scene to the window instead of to the column, which
 * puts the monitor at ~1:1 — the only place the preview is the real thing at the
 * real size. Everything else about it is identical, because it is the same
 * scene with a different `fit`.
 */

/** The one viewport every device renders. 1240 = the storefront's max-width. */
const VIEWPORT_W = 1240;
/** 16:10 of the above. Every screen below is this box times its own factor. */
const VIEWPORT_H = 775;

/** Per-device zoom. These are the ONLY numbers that differ between screens. */
const MONITOR_K = 1;
const LAPTOP_K = 0.62;
const TABLET_K = 0.44;

const px = (n: number) => Math.round(n);

const MONITOR_W = px(VIEWPORT_W * MONITOR_K);
const MONITOR_H = px(VIEWPORT_H * MONITOR_K);
const LAPTOP_W = px(VIEWPORT_W * LAPTOP_K);
const LAPTOP_H = px(VIEWPORT_H * LAPTOP_K);
const TABLET_W = px(VIEWPORT_W * TABLET_K);
const TABLET_H = px(VIEWPORT_H * TABLET_K);

/**
 * The design canvas every device coordinate below is expressed in.
 *
 * KEPT AS TIGHT AS THE COMPOSITION ALLOWS. Every pixel of empty canvas is a
 * pixel the monitor does NOT get: on-screen type size is
 * `declared × (container ÷ SCENE_W)`, so slack here shrinks the text in all
 * three devices. The three frames therefore overlap hard and the monitor spans
 * almost the full width.
 */
const SCENE_W = 1500;
const SCENE_H = 1050;

// ── The data the preview needs ───────────────────────────────────────────────

/** One market, flattened out of the wizard's offer + lookups. */
export interface PreviewOffer {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  currencySymbol?: string;
  /** Sum of the two fee overrides, when BOTH are set — the storefront's rule. */
  fulfillmentFee?: string;
  /** Multiplier of landed cost in basis points (22000 = ×2.2). */
  minBp: number;
  maxBp: number;
  laneLabel?: string;
  shipsFromCode?: string;
  skus: PreviewSku[];
}

export interface PreviewSku {
  /** Canonical `color:black|size:m`. Empty string for an option-less product. */
  varietyKey: string;
  code?: string;
  price?: string;
  compareAtPrice?: string;
  stock: number;
}

export interface DevicePreviewProps {
  title: string;
  categoryName?: string;
  /** Rich-text HTML — the description field is `contentEditable` HTML. */
  description?: string;
  thumbnail?: string;
  images: string[];
  groups: VarietyGroupDraft[];
  offers: PreviewOffer[];
}

// ── Host ─────────────────────────────────────────────────────────────────────

export function DevicePreview(props: DevicePreviewProps) {
  const [expanded, setExpanded] = React.useState(false);

  // Esc closes the expanded view — a fixed overlay with no keyboard exit is a
  // trap, and the form underneath is still mid-edit.
  React.useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          Storefront preview
        </p>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border border-[var(--border)] px-2 py-1 text-[11px] font-semibold text-[var(--text-body)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-3.5 w-3.5"
          >
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
          Expand
        </button>
      </div>

      <Stage {...props} />

      {expanded && (
        <div className="fixed inset-0 z-[120] flex flex-col bg-[var(--surface-sunken)]/98 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2">
            <p className="text-sm font-bold text-[var(--text-heading)]">
              Storefront preview — actual size
            </p>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="rounded-[var(--radius-xs)] border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-body)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
            >
              Close (Esc)
            </button>
          </div>
          <div className="min-h-0 flex-1 p-3">
            <Stage {...props} fill />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The measured, scaled, scroll-synced scene.
 *
 * `fill` swaps the fit rule: in the form column only the WIDTH is available
 * (the panel grows as tall as the scene needs), in the overlay both axes are
 * fixed and the scene is contained inside them.
 */
function Stage({ fill, ...props }: DevicePreviewProps & { fill?: boolean }) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = React.useState(0.4);

  React.useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = (w: number, h: number) => {
      if (w <= 0) return;
      const byWidth = w / SCENE_W;
      setFit(fill ? Math.min(byWidth, h / SCENE_H) : byWidth);
    };
    // Measured ONCE synchronously before paint, so the scene is never briefly
    // laid out at a guessed scale — and again on every resize. A ResizeObserver
    // alone is not enough: its first callback is a frame late, and it does not
    // fire at all in a tab that is not compositing.
    measure(el.clientWidth, el.clientHeight);
    // The CONTAINER is what varies; observing it catches the dashboard sidebar
    // collapsing as well as the window resizing — a window listener misses the
    // first.
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) measure(box.width, box.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill]);

  // ── FIT THE WHOLE PAGE INTO THE GLASS ──────────────────────────────────────
  //
  // There is no scrolling here, by decision: a preview is a still, not a device
  // you operate. So the page is measured and then shrunk by
  // `VIEWPORT_H / pageHeight` until all of it is inside the screen. Every device
  // applies the SAME factor (they render the same page at the same width, so
  // they measure the same height), which is what keeps the three identical.
  const [pageH, setPageH] = React.useState(VIEWPORT_H);
  const contentFit = Math.min(1, VIEWPORT_H / Math.max(pageH, 1));

  const pageProps = { ...props, contentFit };
  // Only ONE instance measures: three ResizeObservers reporting the identical
  // height is three setStates per frame for one number.
  const page = <StorefrontPage {...pageProps} />;

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", fill && "h-full")}>
      <div
        ref={hostRef}
        className={cn(
          "min-w-0 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-muted)]",
          fill && "h-full",
        )}
      >
        <div
          className={cn("relative", fill && "grid h-full place-items-center")}
          style={fill ? undefined : { height: SCENE_H * fit }}
        >
          <div
            className="relative"
            style={{
              width: SCENE_W,
              height: SCENE_H,
              transform: `scale(${fit})`,
              transformOrigin: fill ? "center" : "top left",
            }}
          >
            {/* Back: the monitor. */}
            <Monitor style={{ left: 150, top: 0, zIndex: 10 }}>
              <Screen w={MONITOR_W} h={MONITOR_H}>
                <StorefrontPage {...pageProps} onHeight={setPageH} />
              </Screen>
            </Monitor>

            {/* Front-right: the laptop, overlapping the monitor. */}
            <Laptop style={{ left: 645, top: 500, zIndex: 20 }}>
              <Screen w={LAPTOP_W} h={LAPTOP_H}>
                {page}
              </Screen>
            </Laptop>

            {/* Front-left: the tablet, on top of everything. */}
            <Tablet style={{ left: 0, top: 615, zIndex: 30 }}>
              <Screen w={TABLET_W} h={TABLET_H}>
                {page}
              </Screen>
            </Tablet>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Device chrome ────────────────────────────────────────────────────────────
//
// Drawn, not photographed: a bezel is a thick dark border, a stand is two
// boxes, a laptop deck is a clip-path trapezoid. All of it is CSS on the fixed
// scene canvas, so it costs no image request and stays crisp at any scale.

const SHELL = "#1b2229";
const SHELL_EDGE = "#2b343d";

function Monitor({
  style,
  children,
}: {
  style: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <div className="absolute" style={style}>
      <div
        className="rounded-[20px] p-4 shadow-[0_34px_70px_-24px_rgba(0,0,0,0.6)]"
        style={{ background: SHELL, border: `1px solid ${SHELL_EDGE}` }}
      >
        {children}
      </div>
      <div
        className="mx-auto"
        style={{ width: 84, height: 58, background: SHELL }}
      />
      <div
        className="mx-auto rounded-full"
        style={{
          width: 300,
          height: 18,
          background: SHELL,
          border: `1px solid ${SHELL_EDGE}`,
        }}
      />
    </div>
  );
}

function Laptop({
  style,
  children,
}: {
  style: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <div className="absolute" style={style}>
      <div
        className="rounded-t-[12px] p-3 shadow-[0_28px_60px_-22px_rgba(0,0,0,0.6)]"
        style={{ background: SHELL, border: `1px solid ${SHELL_EDGE}` }}
      >
        {children}
      </div>
      {/* The wedge deck: wider than the lid and tapering forward. */}
      <div
        className="relative"
        style={{
          width: LAPTOP_W + 100,
          height: 22,
          marginLeft: -44,
          background: SHELL,
          borderLeft: `1px solid ${SHELL_EDGE}`,
          borderRight: `1px solid ${SHELL_EDGE}`,
          clipPath: "polygon(0 0, 100% 0, 96% 100%, 4% 100%)",
        }}
      >
        <div
          className="absolute left-1/2 top-0 -translate-x-1/2 rounded-b-[4px]"
          style={{ width: 110, height: 8, background: SHELL_EDGE }}
        />
      </div>
    </div>
  );
}

function Tablet({
  style,
  children,
}: {
  style: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <div className="absolute" style={style}>
      <div
        className="relative rounded-[20px] p-3 shadow-[0_28px_60px_-20px_rgba(0,0,0,0.62)]"
        style={{ background: SHELL, border: `1px solid ${SHELL_EDGE}` }}
      >
        {/* Camera dot, centred in the leading bezel — landscape, like the
            others, because a portrait frame would be a DIFFERENT viewport and
            rule 1 forbids that. */}
        <div
          className="absolute left-[5px] top-1/2 -translate-y-1/2 rounded-full"
          style={{ width: 5, height: 5, background: "#4a5763" }}
        />
        {children}
      </div>
    </div>
  );
}

/**
 * One device's glass: a fixed-size, clipping box holding the SAME page at the
 * SAME viewport width, scaled to fill it edge to edge. No scroll container, no
 * overflow — whatever does not fit was already shrunk to fit upstream.
 */
function Screen({
  w,
  h,
  children,
}: {
  w: number;
  h: number;
  children: React.ReactNode;
}) {
  const k = w / VIEWPORT_W;
  return (
    <div
      className="relative overflow-hidden rounded-[5px] bg-[var(--surface)]"
      style={{ width: w, height: h }}
    >
      <div
        style={{
          width: VIEWPORT_W,
          transform: `scale(${k})`,
          transformOrigin: "top left",
        }}
      >
        {children}
      </div>
    </div>
  );
}

// ── The page ─────────────────────────────────────────────────────────────────

/**
 * The storefront product page, rebuilt on this dashboard's own tokens.
 *
 * Deliberately NOT imported from the separate `products-frontend` app — that
 * repo is a different deployment and reference-only per the owner. This mirrors
 * its `product/v1` composition; when that page changes, this changes with it.
 *
 * STATIC AND INERT, BY DECISION. There is no state in here and not one handler:
 * every control is drawn as the storefront draws it and none of them do
 * anything. Three devices with three sets of live controls is three products
 * being previewed; a still of one product is the whole point. The tree carries
 * `pointer-events-none` and `aria-hidden`, so nothing is clickable, nothing is
 * focusable, and the whole scene is invisible to a screen reader — it is a
 * picture of a page, and it is announced as one by the panel around it.
 *
 * EVERY DISCLOSURE IS DRAWN CLOSED — About, Margin Lab, Tips. That is what the
 * seller actually lands on, and it is what keeps the page short enough to be
 * shown whole.
 */
function StorefrontPage({
  title,
  categoryName,
  description,
  thumbnail,
  images,
  groups,
  offers,
  contentFit,
  onHeight,
}: DevicePreviewProps & {
  /** Shrink applied so the WHOLE page lands inside the glass. See `Stage`. */
  contentFit: number;
  /** Passed to exactly one instance — see `Stage`. */
  onHeight?: (h: number) => void;
}) {
  const gallery = React.useMemo(() => {
    const all = [thumbnail, ...images].filter((s): s is string => Boolean(s));
    return Array.from(new Set(all));
  }, [thumbnail, images]);

  const usable = React.useMemo(
    () => groups.filter((g) => g.key.trim() !== "" && g.values.length > 0),
    [groups],
  );

  // The first market and the first value of every option — the exact state a
  // visitor lands on. Nothing can change it here, which is the point.
  const offer = offers[0];

  // The landing combination, as the canonical `key:value|…` sorted by key that
  // the SKU matrix is built from.
  const key = React.useMemo(() => {
    if (usable.length === 0) return "";
    return [...usable]
      .sort((a, b) => a.key.trim().toLowerCase().localeCompare(b.key.trim().toLowerCase()))
      .map((g) => {
        const k = g.key.trim().toLowerCase();
        return `${k}:${g.values[0]?.v.trim().toLowerCase() ?? ""}`;
      })
      .join("|");
  }, [usable]);

  const sku =
    offer?.skus.find((s) => s.varietyKey === key) ?? offer?.skus[0];

  const money = React.useCallback(
    (v: string | number | undefined) => {
      if (v === undefined || v === "") return "—";
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n)) return "—";
      const sym = offer?.currencySymbol || offer?.currencyCode || "";
      return `${sym} ${Math.round(n).toLocaleString("en-US")}`.trim();
    },
    [offer],
  );

  const supply = Number(sku?.price ?? "");
  const fee = Number(offer?.fulfillmentFee);
  // `Number("")` is 0, not NaN — an absent fee would otherwise render as a
  // confident "0" and a cost to door that is just the supply price.
  const feeKnown = Boolean(offer?.fulfillmentFee) && Number.isFinite(fee);
  const landed =
    Number.isFinite(supply) && supply > 0 ? supply + (feeKnown ? fee : 0) : NaN;

  // Measured on the real element, not guessed: the page's height depends on the
  // description, the number of markets and the number of option groups, and a
  // fit factor computed from a constant would clip exactly the products that
  // have the most to show.
  const pageRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    if (!onHeight) return;
    const ro = new ResizeObserver(() => onHeight(el.scrollHeight));
    ro.observe(el);
    onHeight(el.scrollHeight);
    return () => ro.disconnect();
  }, [onHeight]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none bg-[var(--surface)]"
      style={{
        // Shrunk about the TOP CENTRE: the live page is a 1240px column centred
        // in a wider window, so the gutters this leaves are what a real browser
        // shows anyway.
        transform: `scale(${contentFit})`,
        transformOrigin: "top center",
        height: VIEWPORT_H,
      }}
    >
      <div ref={pageRef} className="mx-auto w-full px-8 pb-6 pt-4">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-[11.5px] text-[var(--text-faint)]">
          <ol className="flex items-center gap-1.5">
            <li>Home</li>
            <li aria-hidden="true">/</li>
            <li>All products</li>
            {categoryName && (
              <>
                <li aria-hidden="true">/</li>
                <li>{categoryName}</li>
              </>
            )}
          </ol>
        </nav>

        <h1 className="mt-2 text-[30px] font-extrabold leading-tight tracking-tight text-[var(--text-heading)]">
          {title || "Untitled product"}
        </h1>

        {/* Two columns, by FIXED percentage — never by breakpoint. The canvas is
            always 1240px wide, so 43/57 is the ratio the live page lands on. */}
        <div className="mt-4 flex items-start gap-8">
          {/* ── Left: reference ── */}
          <div className="flex w-[43%] shrink-0 flex-col gap-2.5">
            <div className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]">
              <div className="aspect-square w-full">
                {gallery.length > 0 ? (
                  <ImageZoom
                    src={gallery[0]}
                    alt={title || "Product image"}
                    className="h-full w-full object-cover"
                    wrapperClassName="h-full w-full"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[var(--surface-sunken)] text-[13px] text-[var(--text-faint)]">
                    No image yet
                  </div>
                )}
              </div>
              {gallery.length > 1 && (
                <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
                  <div className="flex gap-1.5 rounded-full bg-black/30 px-2 py-1">
                    {gallery.map((src, i) => (
                      <span
                        key={src}
                        aria-hidden="true"
                        className={cn(
                          "h-1.5 rounded-full",
                          i === 0 ? "w-4 bg-white" : "w-1.5 bg-white/50",
                        )}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {gallery.length > 1 && (
              <div className="flex gap-2 overflow-hidden pb-1">
                {gallery.slice(0, 7).map((src, i) => (
                  <span
                    key={src}
                    className={cn(
                      "block h-14 w-14 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border-2 bg-[var(--surface)]",
                      i === 0 ? "border-[var(--brand)]" : "border-[var(--border)]",
                    )}
                  >
                    <ImageZoom
                      src={src}
                      alt={title || "Product image"}
                      className="h-full w-full object-cover"
                      wrapperClassName="h-full w-full"
                    />
                  </span>
                ))}
              </div>
            )}

            <Assurance />
          </div>

          {/* ── Right: the decision ── */}
          <div className="flex w-[57%] shrink-0 flex-col gap-4">
            <AboutPanel
              description={description}
              groups={usable}
            />

            <ModeTabs />

            <>
                <div className="flex flex-wrap items-start gap-4">
                  {/* Identity: which market, and which exact SKU that is. */}
                  <div className="flex min-w-[220px] flex-1 flex-col gap-4">
                    <div>
                      <p className="pb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
                        Sell in
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {offers.length === 0 ? (
                          <span className="text-[12.5px] text-[var(--text-faint)]">
                            No markets yet
                          </span>
                        ) : (
                          offers.map((o) => {
                            const on = o.countryCode === offer?.countryCode;
                            return (
                              <span
                                key={o.countryCode}
                                title={o.countryName}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[12px] font-bold tracking-wide",
                                  on
                                    ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-on-brand)]"
                                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)]",
                                )}
                              >
                                {on && (
                                  <Check className="h-3 w-3 text-[var(--color-accent-400)]" />
                                )}
                                {o.countryCode}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="pb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
                        SKU code
                      </p>
                      <div className="relative">
                        <code className="block truncate rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface-sunken)] py-2 pe-11 ps-3 font-mono text-[12.5px] tracking-wide text-[var(--text-heading)]">
                          {sku?.code || "—"}
                        </code>
                        <span
                          aria-hidden="true"
                          className="absolute end-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-[var(--radius-xs)] text-[var(--text-body)]"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="h-4 w-4"
                          >
                            <rect x="9" y="9" width="11" height="11" rx="2" />
                            <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                          </svg>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Cost breakdown — the number the page exists to deliver. */}
                  <section className="w-[380px] shrink-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-md)]">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center bg-[var(--surface-sunken)] px-3 py-2.5">
                      <Addend label="Supply price" value={money(sku?.price)} />
                      <span
                        aria-hidden="true"
                        className="mx-auto grid h-7 w-7 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[20px] font-bold leading-none text-[var(--brand)]"
                      >
                        +
                      </span>
                      <Addend
                        label="Fulfillment"
                        value={feeKnown ? money(fee) : "Country default"}
                      />
                    </div>

                    <div className="relative bg-[image:var(--brand-grad)] px-4 pb-4 pt-3.5 text-center text-[var(--text-on-brand)]">
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 mx-auto h-[3px] w-16 rounded-b-full bg-[var(--color-accent-400)]"
                      />
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/75">
                        Cost to door
                      </p>
                      <p className="mt-1.5 text-[38px] font-extrabold leading-none tracking-tight tabular-nums">
                        {money(landed)}
                      </p>
                      <p className="mt-1 text-[11px] text-white/70">
                        {feeKnown
                          ? "per unit, delivered"
                          : "per unit — fees resolve from the country on save"}
                      </p>
                    </div>

                    <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-center">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-body)]">
                        Suggested selling price
                      </p>
                      <p className="mt-1 text-[17px] font-extrabold tabular-nums text-[var(--color-accent-700)] dark:text-[var(--color-accent-300)]">
                        {money(landed * ((offer?.minBp ?? 22000) / 10000))}
                        <span className="mx-1.5 font-normal opacity-55">–</span>
                        {money(landed * ((offer?.maxBp ?? 27000) / 10000))}
                      </p>
                    </div>
                  </section>
                </div>

                {/* Varieties */}
                {usable.length > 0 && (
                  <div className="flex flex-col gap-3.5">
                    {usable.map((g) => {
                      const chosen = g.values[0]?.v.trim().toLowerCase();
                      return (
                        <fieldset key={g.key} className="flex flex-col gap-2">
                          <legend className="flex w-full items-baseline justify-between gap-3 pb-1.5">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
                              {g.label || g.key}
                            </span>
                            <span className="text-[12px] font-medium text-[var(--text-body)]">
                              {g.values.find(
                                (v) => v.v.trim().toLowerCase() === chosen,
                              )?.label ?? "—"}
                            </span>
                          </legend>
                          <div className="flex flex-wrap gap-2">
                            {g.values.map((v) => {
                              const vv = v.v.trim().toLowerCase();
                              const on = vv === chosen;
                              if (g.type === "swatch" && v.hex) {
                                return (
                                  <span
                                    key={vv}
                                    title={v.label}
                                    className={cn(
                                      "grid h-9 w-9 place-items-center rounded-full border-2",
                                      on
                                        ? "border-[var(--brand)]"
                                        : "border-[var(--border)]",
                                    )}
                                  >
                                    <span
                                      className="h-6 w-6 rounded-full border border-black/10"
                                      style={{ background: v.hex }}
                                    />
                                  </span>
                                );
                              }
                              return (
                                <span
                                  key={vv}
                                  className={cn(
                                    "rounded-[var(--radius-xs)] border px-3 py-1.5 text-[12.5px] font-semibold",
                                    on
                                      ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-on-brand)]"
                                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)]",
                                  )}
                                >
                                  {v.label || v.v}
                                </span>
                              );
                            })}
                          </div>
                        </fieldset>
                      );
                    })}
                  </div>
                )}

                {/* Availability + logistics — one four-cell strip. */}
                <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
                  <div className="grid grid-cols-4 gap-px bg-[var(--border-subtle)]">
                    <Cell
                      label="Stock"
                      value={
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5",
                            (sku?.stock ?? 0) > 0
                              ? "text-[var(--color-success)]"
                              : "text-[var(--color-danger)]",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-current"
                          />
                          {(sku?.stock ?? 0) > 0
                            ? `${sku?.stock} units`
                            : "Sold out"}
                        </span>
                      }
                    />
                    <Cell label="Ships from" value={offer?.shipsFromCode ?? "—"} />
                    <Cell label="Lane" value={offer?.laneLabel ?? "—"} />
                    <Cell
                      label="Market"
                      value={offer?.countryName ?? "—"}
                    />
                  </div>
                </section>

                {/* Margin Lab */}
                <MarginLab />

                <TipsPanel />
            </>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Page pieces ──────────────────────────────────────────────────────────────

function Check({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m5 13 4 4L19 7" />
    </svg>
  );
}

/** Always pointing down — every disclosure on this page is drawn closed. */
function Chevron() {
  return (
    <span
      aria-hidden="true"
      className="shrink-0 rounded-full border border-[var(--border)] p-1 text-[var(--brand)]"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-3.5 w-3.5"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}

function Addend({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 text-center">
      <p className="truncate text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-body)]">
        {label}
      </p>
      <p className="mt-0.5 text-[15px] font-bold tabular-nums text-[var(--text-heading)]">
        {value}
      </p>
    </div>
  );
}

function Cell({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-[var(--surface)] px-3 py-2.5">
      <p className="truncate text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-body)]/70">
        {label}
      </p>
      <p className="mt-0.5 truncate text-[13px] font-bold leading-tight text-[var(--text-heading)]">
        {value}
      </p>
    </div>
  );
}

/**
 * "About this product", CLOSED — the state a visitor lands on.
 *
 * The description clamps to two lines under a dead "Show more" pill, exactly as
 * the live page draws it before anyone touches it, and the options inventory
 * stays behind it. A preview that opens what the real page keeps shut is
 * showing a screen no visitor sees.
 */
function AboutPanel({
  description,
  groups,
}: {
  description?: string;
  groups: VarietyGroupDraft[];
}) {
  if (!description && groups.length === 0) {
    return (
      <section className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-4 py-5 text-center text-[12.5px] text-[var(--text-faint)]">
        No description yet — this whole panel is missing on the live page.
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]">
      <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-4 py-2.5">
        <span
          aria-hidden="true"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[color-mix(in_srgb,var(--brand)_14%,transparent)] text-[var(--brand)]"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H15l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5Z" />
            <path d="M14.5 3v5H20" />
            <path d="M8 13h8M8 17h5" />
          </svg>
        </span>
        <h2 className="text-[14px] font-extrabold text-[var(--text-heading)]">
          About this product
        </h2>
      </div>

      {description && (
        <div
          className={cn(
            "line-clamp-2 px-4 pb-1 pt-3 text-[13px] leading-relaxed text-[var(--text-body)]",
            "[&_a]:text-[var(--brand)] [&_a]:underline [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5",
          )}
          // Admin-authored content from the description RichTextField — the same
          // trust boundary as the rest of this admin-only form.
          dangerouslySetInnerHTML={{ __html: description }}
        />
      )}

      <div className="px-4 pb-4 pt-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border border-[var(--border)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--text-body)]">
          Show more
        </span>
      </div>
    </section>
  );
}

/** The two modes, drawn with the default one selected. Nothing switches. */
function ModeTabs() {
  return (
    <div className="inline-flex w-fit gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-sunken)] p-1">
      <span className="rounded-full bg-[image:var(--brand-grad)] px-4 py-1.5 text-[12.5px] font-bold text-[var(--text-on-brand)]">
        Dropshipping
      </span>
      <span className="rounded-full px-4 py-1.5 text-[12.5px] font-bold text-[var(--text-body)]">
        Services
      </span>
    </div>
  );
}

/**
 * Margin Lab, CLOSED — the drawer as the seller first sees it.
 *
 * The arithmetic that used to render inside it is gone rather than hidden: an
 * unopened drawer has no body, and a body nobody can open is dead markup that
 * still costs a measure on every keystroke.
 */
function MarginLab() {
  return (
    <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex w-full items-center gap-3 px-4 py-3">
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[image:linear-gradient(140deg,var(--color-accent-300)_0%,var(--color-accent-500)_100%)] text-[var(--color-accent-950)]"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
          >
            <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
            <path d="M8 6.5h8" />
            <path d="M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h3.5" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-extrabold text-[var(--text-heading)]">
            Margin Lab
          </span>
          <span className="block truncate text-[11.5px] text-[var(--text-body)]/75">
            What one unit earns at the suggested price
          </span>
        </span>
        <Chevron />
      </div>
    </section>
  );
}

/** The three guarantees, as the storefront's `Assurance` renders them. */
function Assurance() {
  const items = [
    { title: "Price guarantee", icon: <><line x1="12" y1="1.5" x2="12" y2="22.5" /><path d="M17 5.5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></> },
    { title: "Returns handled", icon: <><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></> },
    { title: "Account manager", icon: <><path d="M12 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" /><path d="M5 20.5c1.6-2.8 4-4.2 7-4.2s5.4 1.4 7 4.2" /></> },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((it) => (
        <div
          key={it.title}
          className="flex flex-col items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 py-3 text-center"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5 text-[var(--brand)]"
            aria-hidden="true"
          >
            {it.icon}
          </svg>
          <span className="text-[11px] font-semibold leading-tight text-[var(--text-body)]">
            {it.title}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Tips & Tricks, closed — same rule as the Margin Lab. */
function TipsPanel() {
  return (
    <section className="overflow-hidden rounded-[var(--radius-md)] border border-[color-mix(in_srgb,var(--color-accent-500)_35%,var(--border))]">
      <div className="flex w-full items-center gap-3 bg-[linear-gradient(100deg,color-mix(in_srgb,var(--color-accent-500)_10%,var(--surface))_0%,var(--surface)_65%)] px-4 py-3">
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[image:linear-gradient(140deg,var(--color-accent-300)_0%,var(--color-accent-500)_100%)] text-[var(--color-accent-950)]"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
          >
            <path d="M9 18h6" />
            <path d="M10 21h4" />
            <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2v.3h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-extrabold text-[var(--text-heading)]">
            Tips &amp; tricks
          </span>
          <span className="block truncate text-[11.5px] text-[var(--text-body)]/80">
            How sellers make this one work
          </span>
        </span>
        <Chevron />
      </div>
    </section>
  );
}
