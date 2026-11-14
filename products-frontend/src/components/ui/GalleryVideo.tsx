"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * The product gallery's video player. Zero dependencies — a native `<video>`
 * with a hand-drawn chrome in the design tokens (`--brand-grad`, `--accent-grad`,
 * `--radius-md`), so it costs a few KB of JS and nothing else.
 *
 * PERFORMANCE CONTRACT
 *  • Nothing downloads until it must: `preload="metadata"` (a small range
 *    request for the first frame) on real slides, `"none"` on carousel clones.
 *    The file itself streams only after Play.
 *  • ZERO React renders while playing. Progress, buffer and the clock are
 *    written straight to the DOM from one rAF loop that runs ONLY while the
 *    video plays — paused, it costs nothing. React state flips only on
 *    play/pause/mute/controls-visibility.
 *  • Leaves the viewport or the active slide → paused (IntersectionObserver +
 *    `active` prop). A video never plays where nobody can see it.
 *
 * GESTURES: a tap on the picture toggles play; a horizontal drag still swipes
 * the carousel (the surface does not swallow the pointer — only the control
 * bar does). The click that ends a drag is ignored.
 *
 * KEYBOARD (when focused): Space/K play, M mute, F fullscreen, ←/→ ±5s.
 */

const HIDE_AFTER_MS = 2200;
const TAP_SLOP_PX = 6;

function fmt(s: number): string {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

export function GalleryVideo({
  src,
  title,
  active = true,
  eager = true,
  className,
  autoPlay = false,
  onPlayingChange,
}: {
  /** Start on mount, WITH sound (the viewer opens from a tap, so the browser
   *  allows it). If a browser still refuses, it stays paused on the big play
   *  button — never silently falls back to muted. */
  autoPlay?: boolean;
  src: string;
  title: string;
  /** False when the carousel has moved to another slide — pauses. */
  active?: boolean;
  /** False for carousel clones — they never prefetch. */
  eager?: boolean;
  className?: string;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const fillRef = React.useRef<HTMLDivElement>(null);
  const bufRef = React.useRef<HTMLDivElement>(null);
  const knobRef = React.useRef<HTMLDivElement>(null);
  const clockRef = React.useRef<HTMLSpanElement>(null);
  const raf = React.useRef(0);
  const hideTimer = React.useRef(0);
  const down = React.useRef<{ x: number; y: number } | null>(null);
  const scrubbing = React.useRef(false);

  const [playing, setPlaying] = React.useState(false);
  const [started, setStarted] = React.useState(false);
  // Playback only ever starts from a tap (a user gesture), so sound is allowed.
  const [muted, setMuted] = React.useState(false);
  const [chrome, setChrome] = React.useState(true);
  const [waiting, setWaiting] = React.useState(false);

  // ── DOM-direct progress paint (no React render per frame) ──────────────────
  const paint = React.useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const d = v.duration || 0;
    const p = d ? v.currentTime / d : 0;
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${p})`;
    if (knobRef.current) {
      knobRef.current.style.insetInlineStart = `${p * 100}%`;
      knobRef.current.parentElement?.setAttribute("aria-valuenow", String(Math.round(p * 100)));
    }
    if (bufRef.current && d && v.buffered.length) {
      const end = v.buffered.end(v.buffered.length - 1);
      bufRef.current.style.transform = `scaleX(${Math.min(1, end / d)})`;
    }
    if (clockRef.current) {
      clockRef.current.textContent = `${fmt(v.currentTime)} / ${fmt(d)}`;
    }
  }, []);

  const loop = React.useCallback(() => {
    const tick = () => {
      paint();
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [paint]);

  React.useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // ── Controls auto-hide while playing ───────────────────────────────────────
  const poke = React.useCallback(() => {
    setChrome(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!videoRef.current?.paused && !scrubbing.current) setChrome(false);
    }, HIDE_AFTER_MS);
  }, []);
  React.useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const toggle = React.useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }, []);

  React.useEffect(() => {
    if (!autoPlay) return;
    void videoRef.current?.play().catch(() => {});
  }, [autoPlay]);

  // ── Pause when off-slide or off-screen ─────────────────────────────────────
  React.useEffect(() => {
    if (!active) videoRef.current?.pause();
  }, [active]);

  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) videoRef.current?.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // ── Video events ───────────────────────────────────────────────────────────
  const onPlay = () => {
    setPlaying(true);
    setStarted(true);
    onPlayingChange?.(true);
    cancelAnimationFrame(raf.current);
    loop();
    poke();
  };
  const onPause = () => {
    setPlaying(false);
    setChrome(true);
    onPlayingChange?.(false);
    cancelAnimationFrame(raf.current);
    paint();
  };

  // ── Scrubbing ──────────────────────────────────────────────────────────────
  const seekFrom = (clientX: number, bar: HTMLElement) => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    const r = bar.getBoundingClientRect();
    const rtl = getComputedStyle(bar).direction === "rtl";
    let p = (clientX - r.left) / r.width;
    if (rtl) p = 1 - p;
    v.currentTime = Math.min(1, Math.max(0, p)) * v.duration;
    paint();
  };

  const fullscreen = () => {
    const el = wrapRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (el.requestFullscreen) void el.requestFullscreen().catch(() => {});
    else v?.webkitEnterFullscreen?.(); // iOS Safari
  };

  const onKey = (e: React.KeyboardEvent) => {
    const v = videoRef.current;
    if (!v) return;
    const k = e.key.toLowerCase();
    if (k === " " || k === "k") toggle();
    else if (k === "m") {
      v.muted = !v.muted;
      setMuted(v.muted);
    } else if (k === "f") fullscreen();
    else if (e.key === "ArrowRight") v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
    else if (e.key === "ArrowLeft") v.currentTime = Math.max(0, v.currentTime - 5);
    else return;
    e.preventDefault();
    e.stopPropagation(); // the gallery rail also listens to arrows
    poke();
    paint();
  };

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const showChrome = chrome || !playing;

  return (
    <div
      ref={wrapRef}
      tabIndex={0}
      role="group"
      aria-label={title}
      onKeyDown={onKey}
      onPointerMove={poke}
      className={cn(
        "group/vid relative h-full w-full overflow-hidden bg-[#05080c] outline-none",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]",
        !showChrome && "cursor-none",
        className,
      )}
    >
      <video
        ref={videoRef}
        src={`${src}#t=0.1`}
        playsInline
        preload={eager ? "metadata" : "none"}
        className="h-full w-full object-contain"
        onPlay={onPlay}
        onPause={onPause}
        onEnded={onPause}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onLoadedMetadata={paint}
        onProgress={paint}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
        onClick={(e) => {
          e.stopPropagation(); // never also opens the zoom viewer
          const d = down.current;
          down.current = null;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP_PX) return;
          toggle();
        }}
      />

      {/* Soft vignette so white controls read on any frame. */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/20 transition-opacity duration-300",
          showChrome ? "opacity-100" : "opacity-0",
        )}
      />

      {/* "VIDEO" chip — tells the visitor this slide moves before they tap. */}
      {!started && (
        <span className="pointer-events-none absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-[#ffb642] motion-safe:animate-pulse" />
          Video
        </span>
      )}

      {/* Big centre play — brand gradient disc with a pulsing halo. */}
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={(e) => {
          stop(e);
          toggle();
        }}
        onPointerDown={stop}
        className={cn(
          "absolute left-1/2 top-1/2 grid h-[68px] w-[68px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[var(--text-on-brand)]",
          "bg-[image:var(--brand-grad)] shadow-[0_10px_30px_-6px_rgba(37,99,255,0.65)] ring-1 ring-white/25",
          "transition-[opacity,transform] duration-300 hover:scale-105 active:scale-95",
          playing ? "pointer-events-none scale-90 opacity-0" : "opacity-100",
        )}
      >
        {!playing && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[image:var(--brand-grad)] opacity-40 motion-safe:animate-ping"
          />
        )}
        <svg viewBox="0 0 24 24" className="relative ms-1 h-7 w-7" fill="currentColor" aria-hidden="true">
          <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
        </svg>
      </button>

      {/* Buffering ring. */}
      {waiting && playing && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white/20 border-t-[#ffb642] motion-safe:animate-spin"
        />
      )}

      {/* Control bar — glass strip; owns its pointer so the carousel never swipes from it. */}
      <div
        onPointerDown={stop}
        onClick={stop}
        className={cn(
          "absolute inset-x-2 bottom-2 rounded-[calc(var(--radius-md)-4px)] bg-black/45 px-3 pb-2 pt-2.5 text-white backdrop-blur-md ring-1 ring-white/10",
          "transition-[opacity,transform] duration-300",
          showChrome && started ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0",
        )}
      >
        {/* Progress — buffer + brand fill via scaleX (compositor-only). */}
        <div
          role="slider"
          tabIndex={-1}
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
          className="group/bar relative mb-2 h-4 cursor-pointer touch-none"
          onPointerDown={(e) => {
            scrubbing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seekFrom(e.clientX, e.currentTarget);
          }}
          onPointerMove={(e) => {
            if (scrubbing.current) seekFrom(e.clientX, e.currentTarget);
          }}
          onPointerUp={(e) => {
            scrubbing.current = false;
            e.currentTarget.releasePointerCapture?.(e.pointerId);
            poke();
          }}
        >
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-white/20 transition-[height] group-hover/bar:h-1.5">
            {/* Initial scale via inline `transform` ONLY — a Tailwind `scale-x-*`
                class sets the separate CSS `scale` property, which multiplies with
                the inline transform and pinned the fill at zero width. */}
            <div ref={bufRef} className="absolute inset-0 origin-left bg-white/30 rtl:origin-right" style={{ transform: "scaleX(0)" }} />
            {/* Watched part — primary brand gradient. */}
            <div ref={fillRef} className="absolute inset-0 origin-left bg-[image:var(--brand-grad)] rtl:origin-right" style={{ transform: "scaleX(0)" }} />
          </div>
          {/* Playhead — always visible, grows on hover. */}
          <div
            ref={knobRef}
            className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_3px_rgba(37,99,255,0.45),0_2px_6px_rgba(0,0,0,0.5)] transition-[width,height] group-hover/bar:h-3.5 group-hover/bar:w-3.5 rtl:translate-x-1/2"
            style={{ insetInlineStart: "0%" }}
          />
        </div>

        <div className="flex items-center gap-1">
          <CtrlBtn label={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? (
              <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
            ) : (
              <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
            )}
          </CtrlBtn>
          <CtrlBtn
            label={muted ? "Unmute" : "Mute"}
            onClick={() => {
              const v = videoRef.current;
              if (!v) return;
              v.muted = !v.muted;
              setMuted(v.muted);
            }}
          >
            {muted ? (
              <path d="M4 9v6h4l5 4V5L8 9H4Zm12.6 3 2.7-2.7-1.1-1.1-2.7 2.7-2.7-2.7-1.1 1.1 2.7 2.7-2.7 2.7 1.1 1.1 2.7-2.7 2.7 2.7 1.1-1.1-2.7-2.7Z" />
            ) : (
              <path d="M4 9v6h4l5 4V5L8 9H4Zm11.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4Zm-2.5-8.8v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z" />
            )}
          </CtrlBtn>
          <span ref={clockRef} className="ms-1 text-[11px] font-semibold tabular-nums text-white/85" dir="ltr">
            0:00 / 0:00
          </span>
          <span className="flex-1" />
          <CtrlBtn label="Fullscreen" onClick={fullscreen}>
            <path d="M4 9V4h5v2H6v3H4Zm11-5h5v5h-2V6h-3V4ZM6 15v3h3v2H4v-5h2Zm12 0h2v5h-5v-2h3v-3Z" />
          </CtrlBtn>
        </div>
      </div>
    </div>
  );
}

function CtrlBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffb642]"
    >
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden="true">
        {children}
      </svg>
    </button>
  );
}
