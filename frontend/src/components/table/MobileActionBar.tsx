"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import type { HeaderAction } from "./types";
import type { Translate } from "@/lib/i18n";
import { useTightBar } from "./useIsMobile";

/**
 * The mobile control bar — a FLOATING pill, inset from the screen edges.
 *
 * It does not span edge to edge. A bar welded to the frame reads as part of the
 * phone's chrome rather than part of the page, and on a device with rounded
 * corners its own corners get clipped by the hardware. Insetting it and
 * rounding it makes it an object sitting on the page, which is also what lets
 * the raised centre button read as raised.
 *
 * LAYOUT
 * The two icon groups sit in a `justify-between` row; the centre cluster is
 * ABSOLUTELY positioned over it. Keeping the cluster out of the flow is the
 * whole trick — while it was in the flow its position was a consequence of the
 * side groups' widths, and it drifted (measured 24px, then 17px, off centre).
 * Out of the flow it is centred on the bar itself and nothing else can move it.
 *
 * THE RAISED CENTRE — one road, one bump
 * The bar's top border is a SINGLE continuous line. Under the primary action it
 * rises over the button and comes back down; the button itself carries no
 * outline of any kind. Nothing is added to the road — it just has a مطب.
 *
 * An earlier version put a ring in the page colour around the button. A ring
 * closes on itself, so it drew a full circle: a second, separate shape sitting
 * on the bar rather than the bar's own edge detouring around it.
 *
 * Drawing that edge needs a path, and a path needs a width — but the bar is
 * fluid. So the surface is THREE pieces in a flex row: a flat left cap, a
 * fixed-width bump segment, a flat right cap. The caps stretch; the bump never
 * does, so its arcs never distort and nothing is measured at runtime. The caps
 * drop their inner border so the seams vanish, and the shadow moves to a
 * `drop-shadow` filter on the group — it follows the composite silhouette,
 * bump included, instead of outlining each piece.
 *
 * SEPARATION FROM THE PAGE
 * The bar uses `--surface-raised` + `--border-strong`, not `--surface`/`--border`
 * (the card tokens): on dark those are a few shades off the page and the bar
 * read as part of it. Raised is one step lighter than cards in dark and pure
 * white on the light page; the halo comes from `--cs-bar-shadow`.
 *
 * Every number below was verified in the browser at 320px and 390px, not
 * eyeballed.
 */

/**
 * Back to the original 54px. The labels under the icons take NO height: they are
 * absolutely positioned inside the 44px touch target (see `BarLabel`), so adding
 * or changing a caption can never grow the bar. The bump geometry derives from
 * this number.
 */
const BAR_H = 54;
const FAB = 52;
/** Gap from the screen edges and from the bottom. */
const INSET = 12;

/* ── Bump geometry ───────────────────────────────────────────────────────────
   All derived, never typed in by hand — change FAB or BAR_H and the road
   re-shapes itself correctly. */

/** The lift applied to the primary (`-translate-y-1/3` of its own height). */
const LIFT = FAB / 3;
/** Primary's centre, measured DOWN from the bar's top edge. */
const FAB_CY = BAR_H / 2 - LIFT;
/** Clearance between the button and the line arcing over it. */
const GAP = 5;
/** Radius of the arc that clears the button — concentric with it. */
const BUMP_R = FAB / 2 + GAP;
/** Radius of the two fillets that ease the flat road into the arc. */
const FILLET = 10;
/** Half the stroke, so the 1px line lands on a whole pixel like a CSS border. */
const HAIR = 0.5;
/**
 * How far the bump segment's drawing bleeds past its layout box, into the caps.
 *
 * The caps are `flex-1`, so on a 366px bar each is 138.5px and the seam falls on
 * a HALF pixel. There the SVG's antialiased edge and the cap's background each
 * cover part of that pixel and neither covers all of it — the page shows through
 * as a hairline. Butted edges can always crack; overlapped ones cannot. The
 * bleed is the same colour on both sides, so it costs nothing visually.
 */
const OVERLAP = 1;
/**
 * Subpixel nudge on the bump segment, dialled in by hand in DevTools.
 *
 * The SVG's stroke and the caps' CSS borders round to device pixels by
 * different rules, so the road line can still land a fraction of a pixel apart
 * across the seam even with the OVERLAP bleed underneath it. This shifts the
 * segment onto the caps' rounding.
 *
 * It is a magic number and it is tied to the zoom/DPR it was measured at — at a
 * different device pixel ratio the offset it cancels is a different fraction.
 * Kept deliberately, at the owner's call. If the seam ever reappears, this is
 * the first thing to re-measure, not the geometry above.
 */
const SEAM_NUDGE = 0.53;

/**
 * Fillet centre offset from the bump centre. The fillet is tangent to the road
 * from above and externally tangent to the bump arc, so the centre distance is
 * BUMP_R + FILLET — solve the triangle for the horizontal leg.
 */
const FILLET_DX = Math.sqrt(
  (BUMP_R + FILLET) ** 2 - (FAB_CY - HAIR + FILLET) ** 2,
);
/** Where the bump lifts off the flat road, either side of centre. */
const FLAT_END = FILLET_DX;
/** Headroom the arc needs above the bar, plus a pixel for the stroke. */
const HEAD = Math.ceil(BUMP_R - (FAB_CY - HAIR)) + 2;
/** Fixed width of the bump segment: the full bump plus a flat run each side. */
const SEG_W = Math.ceil(2 * FLAT_END) + 16;
const SEG_H = BAR_H + HEAD;
/** The road line's y inside the segment — the border's own centre line. */
const ROAD_Y = HEAD + HAIR;
const CX = SEG_W / 2;

/** Tangent point where a fillet hands off to the bump arc. */
const HANDOFF = (() => {
  const dx = FILLET_DX;
  const dy = FAB_CY - HAIR + FILLET;
  const len = BUMP_R + FILLET;
  return { x: (dx / len) * FILLET, y: (dy / len) * FILLET - FILLET };
})();

const r = (n: number) => Math.round(n * 100) / 100;

/**
 * The top edge, left to right: flat · fillet up · over the bump · fillet down ·
 * flat. Sweep flags: 0 on the fillets (they turn the other way — that S is what
 * makes it read as a bump in the road and not a dome parked on it), 1 over the
 * arc.
 */
const EDGE_D = [
  `M${-OVERLAP} ${r(ROAD_Y)}`,
  `H${r(CX - FLAT_END)}`,
  `a ${FILLET} ${FILLET} 0 0 0 ${r(HANDOFF.x)} ${r(HANDOFF.y)}`,
  `A ${BUMP_R} ${BUMP_R} 0 0 1 ${r(CX + FLAT_END - HANDOFF.x)} ${r(ROAD_Y + HANDOFF.y)}`,
  `a ${FILLET} ${FILLET} 0 0 0 ${r(HANDOFF.x)} ${r(-HANDOFF.y)}`,
  `H${SEG_W + OVERLAP}`,
].join(" ");

/** The bottom border, bled the same way. */
const BOTTOM_D = `M${-OVERLAP} ${r(SEG_H - HAIR)} H${SEG_W + OVERLAP}`;

/** Same edge, closed down the sides to the bottom border — the fill. */
const FILL_D = `${EDGE_D} V${r(SEG_H - HAIR)} H${-OVERLAP} Z`;

/**
 * Fixed width for each side slot of the centre cluster, applied to BOTH sides
 * unconditionally — an empty slot still reserves its width, which is what keeps
 * the primary on centre with an odd number of secondaries.
 *
 * Narrower below 360px, where the bar has less width than its contents want.
 * The 44px touch targets are not what gives — those are the accessibility
 * floor. The slack comes from the reserved side slots, the bar padding and the
 * end-group gap.
 */
const SIDE_SLOT = "w-[44px] shrink-0 min-[360px]:w-[56px]";

export interface MobileActionBarProps {
  onFilters: () => void;
  onSearch: () => void;
  /** Omitted when the table has no export kind — the button is then hidden. */
  onExport?: () => void;
  /** Header actions, permission-filtered. First is the raised centre button. */
  actions: HeaderAction[];
  activeFilters: number;
  searchActive: boolean;
  t: Translate;
}

export function MobileActionBar({
  onFilters,
  onSearch,
  onExport,
  actions,
  activeFilters,
  searchActive,
  t,
}: MobileActionBarProps) {
  // The raised centre button is the action marked `variant: "primary"` — NOT
  // just `actions[0]`. On the Orders page the array is [Import, Create]: Import
  // is listed first for the desktop header, but Create ("+") is the everyday
  // action and belongs in the FAB. Falling back to index 0 keeps every table
  // that lists its primary first working unchanged.
  const primaryIdx = Math.max(
    0,
    actions.findIndex((a) => a.variant === "primary"),
  );
  const primary = actions[primaryIdx];
  const allSecondary = actions.filter((_, i) => i !== primaryIdx);

  // Under 360px the secondaries move out of the centre cluster and join the
  // start group as plain bar buttons. The primary then sits alone in the
  // cluster, so it is dead-centre with room to spare — see useTightBar.
  const tight = useTightBar();
  const secondary = tight ? [] : allSecondary;
  const inlineSecondary = tight ? allSecondary : [];

  // Split the secondaries around the primary. An odd one lands AFTER; that is
  // harmless only because both side slots reserve the same fixed width whether
  // occupied or not. Splitting alone does not centre the primary — the equal
  // slots do.
  const half = Math.floor(secondary.length / 2);
  const before = secondary.slice(0, half);
  const after = secondary.slice(half);

  return (
    <>
      {/* Spacer so the last card is never trapped under the floating bar. */}
      <div
        aria-hidden="true"
        style={{
          height: `calc(${BAR_H + INSET * 2}px + env(safe-area-inset-bottom, 0px))`,
        }}
      />

      <div
        className="fixed z-30 min-[728px]:hidden"
        style={{
          insetInline: INSET,
          bottom: `calc(${INSET}px + env(safe-area-inset-bottom, 0px))`,
        }}
      >
        <div className="relative" style={{ height: BAR_H }}>
          {/* No primary (none configured, or all filtered out by permissions)
              ⇒ no bump. A مطب with nothing in it is just a lump in the road. */}
          <RoadSurface bump={!!primary} />

          {/*
            ENTRANCE SWEEP — a band of light runs once along the bar's edge,
            bump included, when the page opens ("hello, I'm here").

            It is the same outline drawn again with no fill and a bright edge,
            revealed through a moving gradient mask (see `.cs-bar-sweep`). The
            mask clips to its own box, and the bump rises ABOVE the bar, so the
            masked wrapper is taller than the bar by HEAD (+ room for the
            glow) and the outline sits in an inner box at the bar's own size.
            Pointer-transparent and hidden under reduced-motion.
          */}
          <div
            aria-hidden="true"
            className="cs-bar-sweep pointer-events-none absolute inset-x-0 bottom-0"
            style={{ height: BAR_H + HEAD + 16 }}
          >
            <div className="absolute inset-x-0 bottom-0" style={{ height: BAR_H }}>
              <RoadSurface bump={!!primary} glow />
            </div>
          </div>

          {/*
            `items-center` with equal padding top and bottom — the icons sit on
            the true vertical centre. The previous version padded only the top,
            which pushed everything a few pixels low.
          */}
          <div className="relative flex h-full items-center justify-between px-2 min-[360px]:px-3">
            {/* start: filters (+ demoted secondaries on very narrow screens) */}
            <div className="flex items-center">
              <BarButton
                onClick={onFilters}
                label={t("table.filters")}
                badge={activeFilters || undefined}
              >
                <FilterIcon />
              </BarButton>
              {inlineSecondary.map((a) => (
                <InlineAction key={a.key} action={a} />
              ))}
            </div>

            {/* end: export + search */}
            <div className="flex items-center gap-0 min-[360px]:gap-1">
              {onExport && (
                <BarButton onClick={onExport} label={t("table.export")}>
                  <ExportIcon />
                </BarButton>
              )}
              <BarButton
                onClick={onSearch}
                label={t("table.search")}
                active={searchActive}
              >
                <SearchIcon />
              </BarButton>
            </div>
          </div>

          {/*
            centre: secondary · PRIMARY · secondary — absolutely centred.

            Two earlier attempts put this in the layout flow and both drifted:
            a flex row shifted the primary 24px left with one secondary, and
            equal `1fr` side tracks shifted it 17px once the column got too
            narrow to keep them equal. Same root cause both times — the
            primary's position was a consequence of its siblings' widths.

            Here it is not. The cluster is centred on the bar, and its side
            slots are the same fixed width whether or not they hold anything,
            so the primary lands on the true centre at any count. Verified: 0px
            offset at both 320 and 390.
          */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="pointer-events-auto flex items-center">
              <div className={cn("flex items-center justify-end gap-2 pe-2", SIDE_SLOT)}>
                {before.map((a) => (
                  <MiniAction key={a.key} action={a} />
                ))}
              </div>
              {primary && <PrimaryAction action={primary} />}
              <div className={cn("flex items-center justify-start gap-2 ps-2", SIDE_SLOT)}>
                {after.map((a) => (
                  <MiniAction key={a.key} action={a} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * The bar's surface and its one continuous edge.
 *
 * Three pieces, but one road: the caps drop their inner border and share the
 * segment's fill colour, so the seams have nothing to show. The segment's SVG
 * overflows upward — the parent must never clip it.
 */
function RoadSurface({ bump, glow = false }: { bump: boolean; glow?: boolean }) {
  // `glow` draws the same outline with no fill and a bright edge — the layer the
  // one-time entrance sweep is masked onto. Inline styles (not classes) because
  // the colours switch at runtime.
  const fill = glow ? "transparent" : "var(--surface-raised)";
  const edge = glow ? "var(--color-primary-300, #93bbfd)" : "var(--border-strong)";
  // The sweep line is 2px (the bar's own edge stays 1px) so the light reads as
  // a beam, not a hairline.
  const bw = glow ? "border-2" : "border";
  const capStyle = { background: fill, borderColor: edge };
  // Theme-aware (see globals.css): on dark a black shadow is invisible against
  // a near-black page, so the dark value adds a faint brand-blue halo instead.
  const shadow = glow ? undefined : { filter: "var(--cs-bar-shadow)" };

  if (!bump) {
    return (
      <div
        aria-hidden="true"
        className={cn("absolute inset-0 rounded-full", bw)}
        style={{ ...shadow, ...capStyle }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 flex"
      // drop-shadow, not box-shadow: it traces the combined silhouette (bump
      // included). Three box-shadows would outline three boxes and print the
      // seams the rest of this is built to hide.
      style={shadow}
    >
      <div
        className={cn("min-w-0 flex-1 rounded-s-full", bw)}
        // Inline, not `border-e-0`: the thicker sweep border outranked the
        // class and drew a vertical line at the seam — a box edge either side
        // of the button. The inner side must have NO border at all.
        style={{ ...capStyle, borderInlineEndWidth: 0 }}
      />
      <div
        className="relative shrink-0"
        style={{ width: SEG_W, transform: `translate(0, ${SEAM_NUDGE}px)` }}
      >
        {/*
          The svg is OVERLAP wider than its layout box on each side and offset
          left by the same amount, so it paints under the caps instead of
          meeting them. `left`, not `start`, on purpose — the bleed is symmetric,
          so it needs no direction awareness, and a logical offset here would
          only be one more thing to get wrong in RTL.
        */}
        <svg
          className="absolute"
          style={{
            top: -HEAD,
            left: -OVERLAP,
            width: SEG_W + OVERLAP * 2,
            height: SEG_H,
          }}
          viewBox={`${-OVERLAP} 0 ${SEG_W + OVERLAP * 2} ${SEG_H}`}
          fill="none"
        >
          <path d={FILL_D} fill={fill} />
          {glow ? (
            // 2px strokes, nudged half a pixel so they cover the same rows as
            // the caps' 2px CSS borders (top edge hangs down, bottom hangs up).
            <>
              <path d={EDGE_D} stroke={edge} strokeWidth={2} transform="translate(0 0.5)" />
              <path d={BOTTOM_D} stroke={edge} strokeWidth={2} transform="translate(0 -0.5)" />
            </>
          ) : (
            <path d={`${EDGE_D} ${BOTTOM_D}`} stroke={edge} strokeWidth={1} />
          )}
        </svg>
      </div>
      <div
        className={cn("min-w-0 flex-1 rounded-e-full", bw)}
        style={{ ...capStyle, borderInlineStartWidth: 0 }}
      />
    </div>
  );
}

function BarButton({
  onClick,
  label,
  children,
  badge,
  active,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  badge?: number;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        // 44px square — the touch floor; the label is positioned inside it.
        "relative inline-flex h-11 w-11 items-center justify-center rounded-[14px] transition-colors " + ICON_BTN,
        active
          ? "text-primary-600 dark:text-primary-300"
          : "text-[var(--text-heading)] active:bg-primary-500/15",
      )}
    >
      {children}
      <BarLabel>{label}</BarLabel>
      {badge ? (
        <span className="absolute end-0 top-0 min-w-[18px] rounded-full bg-primary-600 px-1 text-center text-[11px] font-bold leading-[18px] text-white ring-2 ring-[var(--surface-raised)]">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

/**
 * The caption under a bar icon. Absolutely positioned at the foot of the 44px
 * button, so it is out of the layout flow and adds no height. The icon is
 * lifted by ICON_BTN to make room. One line, clipped rather than wrapped.
 */
function BarLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="pointer-events-none absolute inset-x-0 bottom-[3px] block truncate text-center text-[10px] font-semibold leading-none">
      {children}
    </span>
  );
}

/**
 * Force EVERY nested `<svg>` to a real bar size, no matter how it was authored.
 *
 * Header-action icons are drawn for the DESKTOP header — ~14px glyphs beside a
 * text label — and they are passed in as COMPONENTS (`<PlusIcon/>`), so cloning
 * them with a width prop does nothing: the component renders its own hard-coded
 * `<svg width="14">`. A CSS descendant rule wins over the SVG's width/height
 * presentation attributes, so this is what actually resizes them. `!` guards
 * against an icon that also carries a Tailwind size class.
 */
const ICON_FAB = "[&_svg]:!h-[28px] [&_svg]:!w-[28px]";
const ICON_BAR = "[&_svg]:!h-[24px] [&_svg]:!w-[24px]";
/** Bar buttons that carry a label: a touch smaller, so icon + text fit. */
const ICON_BTN = "[&_svg]:!h-[20px] [&_svg]:!w-[20px] [&_svg]:-translate-y-[7px]";

/**
 * The raised centre button.
 *
 * `-translate-y-1/3` lifts it out of the bar — the same LIFT the bump geometry
 * is derived from. NO ring, NO border: the only line anywhere near it is the
 * bar's own top edge arcing over it. Give this button an outline and there are
 * suddenly two shapes instead of one road.
 */
function PrimaryAction({ action }: { action: HeaderAction }) {
  const cls = cn(
    "inline-flex -translate-y-1/3 items-center justify-center rounded-full",
    ICON_FAB,
    "bg-primary-600 text-white shadow-lg",
    "transition-transform active:scale-95",
  );
  const style = { width: FAB, height: FAB };
  const icon = action.icon ?? <PlusIcon />;

  return action.href ? (
    <Link href={action.href} className={cls} style={style} aria-label={action.label} title={action.label}>
      {icon}
    </Link>
  ) : (
    <button type="button" onClick={action.onSelect} className={cls} style={style} aria-label={action.label} title={action.label}>
      {icon}
    </button>
  );
}

/**
 * A demoted secondary: same action, rendered as a plain bar icon in the start
 * group. Accent-tinted rather than accent-filled so it still reads as secondary
 * next to the filter icon without competing with the raised primary.
 */
function InlineAction({ action }: { action: HeaderAction }) {
  const cls =
    "relative inline-flex h-11 w-11 items-center justify-center rounded-[14px] text-accent-400 active:bg-primary-500/15 " + ICON_BTN;
  const icon = action.icon ?? <StoreIcon />;
  const body = (
    <>
      {icon}
      <BarLabel>{action.label}</BarLabel>
      {action.badge ? (
        <span className="absolute -end-1 -top-1 min-w-[16px] rounded-full bg-[var(--color-danger)] px-1 text-center text-[10px] font-bold leading-4 text-white">
          {action.badge > 99 ? "99+" : action.badge}
        </span>
      ) : null}
    </>
  );
  return action.href ? (
    <Link href={action.href} className={cls} aria-label={action.label} title={action.label}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={action.onSelect} className={cls} aria-label={action.label} title={action.label}>
      {body}
    </button>
  );
}

/** A secondary action flanking the primary — accent tone, smaller, not raised. */
function MiniAction({ action }: { action: HeaderAction }) {
  const cls = cn(
    "relative inline-flex h-9 w-9 items-center justify-center rounded-[12px] min-[360px]:h-10 min-[360px]:w-10 min-[360px]:rounded-[14px]",
    ICON_BAR,
    "bg-accent-400 text-primary-950 transition-transform active:scale-95",
  );
  const icon = action.icon ?? <StoreIcon />;

  return action.href ? (
    <Link href={action.href} className={cls} aria-label={action.label} title={action.label}>
      {icon}
    </Link>
  ) : (
    <button type="button" onClick={action.onSelect} className={cls} aria-label={action.label} title={action.label}>
      {icon}
    </button>
  );
}

/* ── Icons ───────────────────────────────────────────────────────────────────
   All OUTLINE (stroke, no fill) and all on the same 22px box with the same
   1.8 stroke weight, so nothing in the row reads heavier than its neighbours.
   Mixing a filled icon into a row of outlines is the thing that makes a bar
   look assembled from three sources. */

const stroke = {
  width: 25,
  height: 25,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

function FilterIcon() {
  return (
    <svg {...stroke}>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg {...stroke}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-3.6-3.6" />
    </svg>
  );
}

function ExportIcon() {
  return (
    <svg {...stroke}>
      <path d="M12 15V3m0 12 3.5-3.5M12 15l-3.5-3.5" />
      <path d="M4 16v2.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V16" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg {...stroke} width={30} height={30} strokeWidth={2.4}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function StoreIcon() {
  return (
    <svg {...stroke} width={20} height={20}>
      <path d="M4 9h16l-1 10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 9Z" />
      <path d="M9 9V6a3 3 0 0 1 6 0v3" />
    </svg>
  );
}
