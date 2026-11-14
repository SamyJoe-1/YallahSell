"use client";

/**
 * First-run welcome for newly registered merchants.
 *
 * Shown by DashboardShell when `shouldShowWelcome()` says so (no request — see
 * welcomeGate.ts). This file and its CSS are a separate lazy chunk: only the
 * merchant who actually gets the welcome downloads them.
 *
 * Deliberately NOT dismissible from outside: no scrim click, no Escape. The
 * only exits are the action buttons and the explicit "explore on my own".
 */

import "./welcome.css";
import * as React from "react";
import { createPortal } from "react-dom";
import type { AuthUser } from "@/lib/api/auth";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Icon, type IconName } from "@/components/shell/icons";
import { markWelcomeSeen } from "./welcomeGate";

const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

interface Action {
  key: string;
  title: MessageKey;
  href: string;
  external?: boolean;
  icon: IconName | "plug";
  /** Icon chip gradient. */
  tint: string;
}

const ACTIONS: Action[] = [
  {
    key: "orders",
    title: "welcome.orders.title",
    href: "/orders",
    icon: "orders",
    tint: "linear-gradient(135deg,#5f94fb,#2563ff)",
  },
  {
    key: "integrations",
    title: "welcome.integrations.title",
    href: "/integrations",
    icon: "plug",
    tint: "linear-gradient(135deg,#b794f6,#7c3aed)",
  },
  {
    key: "store",
    title: "welcome.store.title",
    href: "/my-store",
    icon: "storefront",
    tint: "linear-gradient(135deg,#4ade80,#16a34a)",
  },
  {
    key: "marketplace",
    title: "welcome.marketplace.title",
    href: PRODUCTS_URL,
    external: true,
    icon: "cart",
    tint: "linear-gradient(135deg,#ffce6b,#fa9c1b)",
  },
];

function PlugIcon(): React.ReactElement {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0V7zM12 17v5" />
    </svg>
  );
}

/* ── Confetti: dependency-free canvas burst, self-terminating ─────────── */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  tilt: number;
  vt: number;
  color: string;
  shape: 0 | 1 | 2;
}

const CONFETTI_COLORS = ["#ffce6b", "#fa9c1b", "#ff5a6e", "#5f94fb", "#22c55e", "#a78bfa", "#ffffff", "#38bdf8"];

/** Where the card sits on screen — confetti is fired from it, onto the FULL viewport. */
interface CardBox {
  left: number;
  right: number;
  top: number;
  /** Bottom edge of the illustrated stage (where the SVG poppers are). */
  stageBottom: number;
}

function runConfetti(canvas: HTMLCanvasElement, card: CardBox): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.scale(dpr, dpr);

  const parts: Particle[] = [];
  const rand = (a: number, b: number): number => a + Math.random() * (b - a);
  const burst = (x: number, y: number, angleDeg: number, spread: number, count: number, speed: [number, number]): void => {
    for (let i = 0; i < count; i++) {
      const a = ((angleDeg + rand(-spread, spread)) * Math.PI) / 180;
      const s = rand(speed[0], speed[1]);
      parts.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        rot: rand(0, Math.PI * 2),
        vr: rand(-0.25, 0.25),
        w: rand(5, 10),
        h: rand(8, 14),
        tilt: rand(0, Math.PI * 2),
        vt: rand(0.08, 0.2),
        color: CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0],
        shape: Math.floor(Math.random() * 3) as 0 | 1 | 2,
      });
    }
  };

  // The canvas covers the whole viewport, so pieces leave the card and fly
  // across the page instead of being clipped at its edge.
  const boost = Math.max(1, Math.min(height / 700, 1.6)); // bigger screens, longer throws
  const popY = card.stageBottom - 18;
  const midX = (card.left + card.right) / 2;
  // 1) a shower drifting down over the whole screen as the card lands
  for (let i = 0; i < 50; i++) burst(rand(0, width), rand(-80, -10), 90, 25, 1, [1, 3]);
  const timers = [
    // 2) the two SVG poppers fire OUTWARD — up and away past the card's edges
    window.setTimeout(() => {
      burst(card.left + 30, popY, -125, 30, 80, [10 * boost, 19 * boost]);
      burst(card.right - 30, popY, -55, 30, 80, [10 * boost, 19 * boost]);
    }, 1050),
    // 3) the parcel bursts in every direction from the scene centre
    window.setTimeout(() => {
      burst(midX, card.top + (popY - card.top) * 0.6, -90, 160, 70, [6 * boost, 13 * boost]);
    }, 1300),
    // 4) …and the opposite: two cannons at the screen's bottom corners fire IN
    window.setTimeout(() => {
      burst(0, height, -58, 14, 60, [14 * boost, 22 * boost]);
      burst(width, height, -122, 14, 60, [14 * boost, 22 * boost]);
    }, 1600),
  ];

  let raf = 0;
  let last = performance.now();
  const started = last;
  const tick = (now: number): void => {
    const dt = Math.min((now - last) / 16.67, 3); // frame-rate independent
    last = now;
    ctx.clearRect(0, 0, width, height);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vy += 0.32 * dt;
      p.vx *= Math.pow(0.985, dt);
      p.vy *= Math.pow(0.985, dt);
      p.x += (p.vx + Math.sin(p.tilt) * 0.6) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.tilt += p.vt * dt;
      if (p.y > height + 30 || p.x < -60 || p.x > width + 60) {
        parts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.tilt)); // the 3D flutter
      ctx.fillStyle = p.color;
      if (p.shape === 1) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 2) {
        ctx.fillRect(-p.w, -1.5, p.w * 2, 3); // ribbon
      } else {
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    const elapsed = now - started;
    if (elapsed < 1800 || (parts.length > 0 && elapsed < 8000)) {
      raf = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
  };
}

/* ── The illustrated scene ─────────────────────────────────────────── */

function Sparkle({ x, y, s = 1, delay, color = "#fff" }: { x: number; y: number; s?: number; delay: number; color?: string }): React.ReactElement {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path className="wlc-sparkle" style={{ animationDelay: `${delay}s` }} d="M0 -8 L2 -2 L8 0 L2 2 L0 8 L-2 2 L-8 0 L-2 -2Z" fill={color} />
    </g>
  );
}

function Coin({ x, y, delay }: { x: number; y: number; delay: number }): React.ReactElement {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="wlc-pop-in" style={{ animationDelay: `${1.5 + delay}s` }}>
        <g className="wlc-float" style={{ animationDelay: `${delay}s` }}>
          <g className="wlc-coin" style={{ animationDelay: `${delay}s` }}>
            <circle r="11" fill="#ffc53d" stroke="#e59a0c" strokeWidth="2.5" />
            <circle r="6.5" fill="none" stroke="#fff4cc" strokeWidth="1.6" />
            <path d="M0 -3.5 L0 3.5" stroke="#e59a0c" strokeWidth="2" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </g>
  );
}

function Balloon({ x, y, color, delay }: { x: number; y: number; color: string; delay: number }): React.ReactElement {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="wlc-balloon" style={{ animationDelay: `${delay}s, ${delay + 1.6}s` }}>
        <path d="M0 21 C-4 34 4 44 -2 58 C-6 68 2 76 0 86" stroke="rgba(255,255,255,0.55)" strokeWidth="1.2" fill="none" />
        <ellipse cx="0" cy="0" rx="14" ry="17" fill={color} />
        <ellipse cx="-5" cy="-6" rx="3.5" ry="5.5" fill="#fff" opacity="0.45" />
        <path d="M-3 16 L3 16 L0 21Z" fill={color} />
      </g>
    </g>
  );
}

function Scene(): React.ReactElement {
  return (
    // `meet` + visible overflow: nothing in the composition is ever cropped,
    // and on a wide card the balloons/truck spill into the side margins.
    <svg className="wlc-scene relative block h-full w-full overflow-visible" viewBox="0 0 480 210" preserveAspectRatio="xMidYMax meet" aria-hidden>
      <defs>
        <linearGradient id="wlc-beam-g" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffe08a" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffe08a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="wlc-box-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e6ac63" />
          <stop offset="1" stopColor="#c27c33" />
        </linearGradient>
        <linearGradient id="wlc-rocket-g" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d9e4ff" />
        </linearGradient>
      </defs>

      {/* night-sky dust */}
      {[
        [40, 24], [96, 18], [150, 34], [330, 20], [402, 30], [452, 16], [222, 12], [280, 50], [60, 120], [430, 120],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={i % 3 === 0 ? 1.6 : 1} fill="#fff" opacity={0.5} />
      ))}

      {/* ground */}
      <ellipse cx="240" cy="198" rx="230" ry="14" fill="rgba(255,255,255,0.07)" />
      <path d="M0 194 H480" stroke="rgba(255,255,255,0.14)" strokeWidth="1" strokeDasharray="6 8" />

      {/* delivery truck crossing the horizon (behind the parcel) */}
      <g transform="translate(0 160)">
        <g className="wlc-truck">
          <g className="wlc-truck-body">
            <path d="M-26 8 H-10 M-30 16 H-12 M-22 24 H-8" stroke="rgba(255,255,255,0.5)" strokeWidth="2" strokeLinecap="round" />
            <rect x="0" y="0" width="44" height="26" rx="3" fill="#fff" />
            <rect x="4" y="9" width="36" height="5" rx="2" fill="#ffb642" />
            <path d="M44 8 H55 L63 17 V26 H44Z" fill="#5f94fb" />
            <path d="M47 11 H54 L59 17 H47Z" fill="#cfe0ff" />
          </g>
          <g transform="translate(12 28)">
            <g className="wlc-wheel">
              <circle r="6" fill="#0d1b4a" />
              <path d="M-3 0 H3 M0 -3 V3" stroke="#93bbfd" strokeWidth="1.6" />
            </g>
          </g>
          <g transform="translate(52 28)">
            <g className="wlc-wheel">
              <circle r="6" fill="#0d1b4a" />
              <path d="M-3 0 H3 M0 -3 V3" stroke="#93bbfd" strokeWidth="1.6" />
            </g>
          </g>
        </g>
      </g>

      {/* light beam out of the opened parcel */}
      <polygon className="wlc-beam" points="208,142 272,142 316,20 164,20" fill="url(#wlc-beam-g)" />

      {/* rocket — rendered BEHIND the parcel body so it launches out of it */}
      <g className="wlc-rocket-launch">
        <g className="wlc-rocket-hover">
          <circle className="wlc-puff" cx="232" cy="122" r="6" fill="#fff" />
          <circle className="wlc-puff" style={{ animationDelay: "0.5s" }} cx="248" cy="124" r="7" fill="#fff" />
          <circle className="wlc-puff" style={{ animationDelay: "1s" }} cx="240" cy="120" r="5" fill="#fff" />
          <path className="wlc-flame" d="M229 104 Q240 146 251 104Z" fill="#ffb642" />
          <path className="wlc-flame-inner" d="M234.5 104 Q240 128 245.5 104Z" fill="#fff3c4" />
          <path d="M226 86 L210 110 L227 105Z" fill="#ff5a6e" />
          <path d="M254 86 L270 110 L253 105Z" fill="#ff5a6e" />
          <path d="M240 36 C255 51 257 74 254 105 L226 105 C223 74 225 51 240 36Z" fill="url(#wlc-rocket-g)" />
          <path d="M240 36 C247 43 251 50 253 57 L227 57 C229 50 233 43 240 36Z" fill="#ff5a6e" />
          <circle cx="240" cy="74" r="8" fill="#2563ff" stroke="#cfe0ff" strokeWidth="3" />
          <circle cx="237" cy="71" r="2.4" fill="#fff" opacity="0.8" />
          <rect x="237" y="94" width="6" height="15" rx="3" fill="#ff5a6e" />
        </g>
      </g>

      {/* the parcel */}
      <g className="wlc-box">
        <rect x="200" y="140" width="80" height="54" rx="4" fill="url(#wlc-box-g)" />
        <rect x="200" y="140" width="80" height="8" fill="#a8672a" opacity="0.55" />
        <rect x="234" y="140" width="12" height="54" fill="#f3c98b" />
        <rect x="208" y="166" width="20" height="14" rx="2" fill="#fff" opacity="0.92" />
        <path d="M211 171 H225 M211 175 H221" stroke="#c27c33" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M258 170 l6 -6 l6 6 M264 164 v12" stroke="#7a4a1c" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.55" />
        <g className="wlc-lid">
          <rect x="195" y="128" width="90" height="14" rx="3" fill="#e9b26c" />
          <rect x="234" y="128" width="12" height="14" fill="#f3c98b" />
        </g>
      </g>

      {/* satellites */}
      <Coin x={158} y={74} delay={0} />
      <Coin x={330} y={64} delay={0.6} />
      <Coin x={316} y={124} delay={1.1} />

      <g transform="translate(108 112)">
        <g className="wlc-pop-in" style={{ animationDelay: "1.8s" }}>
          <g className="wlc-float" style={{ animationDelay: "0.3s" }}>
            <path d="M-7 -8 C-7 -18 7 -18 7 -8" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
            <rect x="-13" y="-9" width="26" height="25" rx="4" fill="#ff5a6e" />
            <path d="M-5 3 l4 4 l7 -8" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
      </g>

      <g transform="translate(372 108)">
        <g className="wlc-pop-in" style={{ animationDelay: "2s" }}>
          <g className="wlc-float" style={{ animationDelay: "0.9s" }}>
            <path d="M0 16 C-12 2 -13 -4 -13 -7 A13 13 0 0 1 13 -7 C13 -4 12 2 0 16Z" fill="#22c55e" />
            <circle cy="-7" r="5" fill="#fff" />
          </g>
        </g>
      </g>

      <g transform="translate(96 50)">
        <g className="wlc-pop-in" style={{ animationDelay: "2.2s" }}>
          <g className="wlc-float" style={{ animationDelay: "1.4s" }}>
            <rect x="-17" y="-13" width="34" height="26" rx="6" fill="#fff" />
            <path d="M-11 6 L-4 -1 L1 3 L10 -7" stroke="#22c55e" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M5 -7 H10 V-2" stroke="#22c55e" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
      </g>

      {/* balloons */}
      <Balloon x={34} y={58} color="#ff5a6e" delay={0.4} />
      <Balloon x={62} y={82} color="#ffc53d" delay={0.6} />
      <Balloon x={446} y={52} color="#22c55e" delay={0.5} />
      <Balloon x={418} y={80} color="#a78bfa" delay={0.75} />

      {/* party poppers + streamers */}
      <g className="wlc-popper">
        <path d="M10 208 L28 176 L46 194Z" fill="#ffb642" />
        <path d="M17 196 L33 182 M22 203 L39 188" stroke="#ff5a6e" strokeWidth="3" />
      </g>
      <path className="wlc-streamer" d="M38 184 C62 150 52 140 84 118" stroke="#ff5a6e" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path className="wlc-streamer" style={{ animationDelay: "1.12s" }} d="M40 188 C78 172 70 150 112 146" stroke="#5f94fb" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path className="wlc-streamer" style={{ animationDelay: "1.18s" }} d="M34 182 C40 150 30 130 50 106" stroke="#ffe08a" strokeWidth="2.5" fill="none" strokeLinecap="round" />

      <g className="wlc-popper">
        <path d="M470 208 L452 176 L434 194Z" fill="#ffb642" />
        <path d="M463 196 L447 182 M458 203 L441 188" stroke="#5f94fb" strokeWidth="3" />
      </g>
      <path className="wlc-streamer" d="M442 184 C418 150 428 140 396 118" stroke="#22c55e" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path className="wlc-streamer" style={{ animationDelay: "1.12s" }} d="M440 188 C402 172 410 150 368 146" stroke="#ff5a6e" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path className="wlc-streamer" style={{ animationDelay: "1.18s" }} d="M446 182 C440 150 450 130 430 106" stroke="#a78bfa" strokeWidth="2.5" fill="none" strokeLinecap="round" />

      {/* sparkles */}
      <Sparkle x={192} y={44} delay={0.2} />
      <Sparkle x={292} y={34} s={0.8} delay={0.9} color="#ffe08a" />
      <Sparkle x={250} y={14} s={0.6} delay={1.5} />
      <Sparkle x={140} y={150} s={0.7} delay={0.6} color="#ffe08a" />
      <Sparkle x={348} y={160} s={0.8} delay={1.2} />
      <Sparkle x={398} y={150} s={0.55} delay={0.3} color="#ffe08a" />
      <Sparkle x={120} y={22} s={0.6} delay={1.8} />
      <Sparkle x={370} y={28} s={0.7} delay={0.5} />
    </svg>
  );
}

/* ── The dialog ────────────────────────────────────────────────────── */

export function WelcomeModal({
  user,
  onDone,
  onStartTour,
}: {
  user: AuthUser;
  onDone: () => void;
  /** "Take the guided setup" — the shell runs the spotlight tour. */
  onStartTour: () => void;
}): React.ReactElement | null {
  const { t } = useI18n();
  const router = useAppRouter();
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const titleId = React.useId();
  const descId = React.useId();

  // Seen the moment it is SHOWN: a refresh mid-modal must not replay it.
  // (Client-only component — loaded with ssr:false — so no mount gate needed.)
  React.useEffect(() => {
    markWelcomeSeen(user.id);
  }, [user.id]);

  // Page behind stops scrolling; Escape is swallowed (exit is via buttons
  // only); Tab is trapped inside the card.
  React.useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.key !== "Tab" || !cardRef.current) return;
      const f = cardRef.current.querySelectorAll<HTMLElement>("button:not([disabled])");
      if (f.length === 0) return;
      const first = f[0];
      const lastEl = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    const id = requestAnimationFrame(() => cardRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus());
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey, true);
      cancelAnimationFrame(id);
    };
  }, []);

  React.useEffect(() => {
    if (!canvasRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = cardRef.current?.getBoundingClientRect();
    const st = stageRef.current?.getBoundingClientRect();
    if (!c || !st) return;
    // The card is still mid-entrance (translateY 40px) — the offset is small
    // enough not to matter for where the bursts originate.
    return runConfetti(canvasRef.current, { left: c.left, right: c.right, top: c.top, stageBottom: st.bottom });
  }, []);

  const go = (a: Action): void => {
    onDone();
    if (a.external) window.open(a.href, "_blank", "noopener,noreferrer");
    else router.push(a.href);
  };

  const name = user.firstName?.trim() || user.username;

  return createPortal(
    <div
      className="wlc-backdrop fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-[rgba(6,12,30,0.62)] p-3 backdrop-blur-[6px] sm:p-4"
      style={{ paddingInlineStart: "max(1rem, var(--cs-shell-inset, 0px))" }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="wlc-card relative my-auto w-full max-w-[580px] overflow-hidden rounded-[22px] sm:rounded-[28px] border border-[var(--border)] bg-[var(--surface-card)] shadow-[0_40px_120px_-20px_rgba(13,27,74,0.55)]"
      >
        {/* Scene — short on phones so the whole dialog fits without scrolling */}
        <div ref={stageRef} className="wlc-stage relative h-[118px] overflow-hidden sm:h-[210px]">
          <div className="wlc-rays pointer-events-none absolute left-1/2 top-[62%] h-[620px] w-[620px] -translate-x-1/2 -translate-y-1/2" />
          <div className="wlc-glow pointer-events-none absolute left-1/2 top-[58%] h-[180px] w-[180px] -translate-x-1/2 -translate-y-1/2 rounded-full sm:h-[260px] sm:w-[260px]" />
          <Scene />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-b from-transparent to-[var(--surface-card)] sm:h-10" />
        </div>

        {/* Copy */}
        <div className="relative px-4 pb-3 pt-0.5 text-center sm:px-8 sm:pb-6 sm:pt-1">
          <span
            className="wlc-rise hidden items-center gap-1.5 rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--brand)] sm:inline-flex"
            style={{ animationDelay: "1.2s" }}
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#22c55e]" />
            {t("welcome.badge")}
          </span>
          <h2
            id={titleId}
            className="wlc-rise text-[19px] font-bold leading-tight text-[var(--text-heading)] sm:mt-3 sm:text-[26px]"
            style={{ animationDelay: "1.3s" }}
          >
            {t("welcome.title", { name })}
          </h2>
          <p
            id={descId}
            className="wlc-rise mx-auto mt-1 max-w-[440px] text-[12.5px] leading-snug text-[var(--text-muted)] sm:mt-2 sm:text-sm sm:leading-relaxed"
            style={{ animationDelay: "1.4s" }}
          >
            {t("welcome.subtitle")}
          </p>

          {/* Four compact tiles: icon circle + centred label — 2×2 on phones, one row from sm */}
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:mt-5 sm:grid-cols-4 sm:gap-2.5">
            {ACTIONS.map((a, i) => (
              <button
                key={a.key}
                type="button"
                onClick={() => go(a)}
                className="wlc-tile wlc-rise group flex flex-col items-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] px-1 py-2.5 outline-none hover:border-[var(--brand)] hover:shadow-[0_14px_30px_-14px_rgba(37,99,255,0.45)] focus-visible:ring-2 focus-visible:ring-[var(--brand)] sm:gap-2 sm:py-3.5"
                style={{ animationDelay: `${1.5 + i * 0.08}s` }}
              >
                <span
                  className="wlc-tile-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-md sm:h-12 sm:w-12"
                  style={{ background: a.tint }}
                >
                  {a.icon === "plug" ? <PlugIcon /> : <Icon name={a.icon} size={19} />}
                </span>
                <span className="text-center text-[11px] font-semibold leading-tight text-[var(--text-heading)] sm:text-[12.5px]">
                  {t(a.title)}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            data-autofocus
            onClick={() => {
              onDone();
              onStartTour();
            }}
            className="wlc-shine wlc-rise mt-3 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(37,99,255,0.7)] outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 sm:mt-4 sm:py-3"
            style={{ background: "var(--brand-grad)", animationDelay: "1.85s" }}
          >
            <Icon name="rocket" size={17} />
            {t("welcome.guide")}
          </button>
          <button
            type="button"
            onClick={onDone}
            className="wlc-rise mt-1 w-full rounded-xl py-1.5 text-[12.5px] font-medium text-[var(--text-muted)] outline-none transition-colors hover:text-[var(--text-heading)] focus-visible:ring-2 focus-visible:ring-[var(--brand)] sm:mt-2 sm:py-2 sm:text-[13px]"
            style={{ animationDelay: "1.95s" }}
          >
            {t("welcome.later")}
          </button>
        </div>
      </div>
      {/* Full-viewport, ABOVE the card: confetti flies out of the dialog. */}
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-[1] h-full w-full" aria-hidden />
    </div>,
    document.body,
  );
}
