"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/catalog";
import type { VarietyGroup } from "@/lib/catalog";
import type { LandingPage, LandingSku } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import {
  applyChoiceAvailable,
  canonicalKey,
  indexOf,
  initialSelection,
  isAvailable,
} from "@/lib/variants";
import { SmartImg } from "@/components/ui/SmartImg";
import { CartIcon, ChevronIcon, TapIcon } from "./icons";
import { OrderForm } from "./OrderForm";

/**
 * The interactive half of the landing page.
 *
 * ONE client component owns the selection, because the chosen variety changes
 * the gallery, the rail, the price, the order summary AND the sticky bar at
 * once. Splitting that state across islands would mean either prop-drilling
 * through server components (impossible) or a store for four fields (overkill).
 *
 * Everything that does NOT react to the customer — trust strip, reviews,
 * collapsed detail, footer — is rendered on the server and passed in here as
 * nodes. So the page's text payload costs no JavaScript, and this bundle
 * carries only what actually moves.
 *
 * The combination logic is NOT reimplemented here: `lib/variants` already
 * resolves the seller-facing picker and its rules are the ones we want
 * (unreachable values dimmed not hidden, a click on a dimmed value repairs the
 * other axes rather than erroring). It was widened to `VariantLike` so this
 * page can share it rather than grow a second, subtly different copy.
 */
export function LandingRuntime({
  page,
  copy,
  trust,
  reviews,
  details,
}: {
  page: LandingPage;
  copy: LandingCopy;
  trust: React.ReactNode;
  reviews: React.ReactNode;
  details: React.ReactNode;
}) {
  const index = React.useMemo(() => indexOf(page.skus), [page.skus]);
  const [selection, setSelection] = React.useState<Record<string, string>>(() =>
    initialSelection(index),
  );
  const [qty, setQty] = React.useState(1);

  const sku: LandingSku | undefined =
    index.byKey.get(canonicalKey(selection)) ?? page.skus[0];

  const swatchAxis = page.varieties.find((g) => g.kind === "swatch");
  const otherAxes = page.varieties.filter((g) => g.kind !== "swatch");

  /* Which gallery slide belongs to which variety value. Built once. */
  const imageFor = React.useCallback(
    (axisKey: string, value: string): number => {
      const hit = index.entries.find((e) => e.sel[axisKey] === value);
      return hit?.sku.imageIndex ?? 0;
    },
    [index],
  );

  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const [slide, setSlide] = React.useState(0);

  const goTo = React.useCallback((i: number) => {
    const track = trackRef.current;
    if (!track) return;
    const el = track.children[i] as HTMLElement | undefined;
    if (!el) return;
    track.scrollTo({ left: el.offsetLeft - track.offsetLeft, behavior: "smooth" });
  }, []);

  const choose = React.useCallback(
    (axisKey: string, value: string) => {
      const next = applyChoiceAvailable(index, selection, axisKey, value);
      setSelection(next);
      if (swatchAxis) {
        const target = index.byKey.get(canonicalKey(next))?.imageIndex;
        if (typeof target === "number") goTo(target);
      }
    },
    [index, selection, swatchAxis, goTo],
  );

  /*
    Gallery scroll → selection. Swiping to the burgundy photo selects burgundy,
    so the picture and the price can never disagree about what is being bought.
    Guarded by rAF because a scroll fires far more often than a frame.
  */
  const onScroll = React.useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const box = track.getBoundingClientRect();
    let best = 0;
    let min = Infinity;
    for (let i = 0; i < track.children.length; i++) {
      const r = (track.children[i] as HTMLElement).getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - (box.left + box.width / 2));
      if (d < min) {
        min = d;
        best = i;
      }
    }
    setSlide(best);
    if (swatchAxis) {
      const value = swatchAxis.values.find((v) => imageFor(swatchAxis.key, v.value) === best);
      if (value && selection[swatchAxis.key] !== value.value) {
        setSelection((s) => applyChoiceAvailable(index, s, swatchAxis.key, value.value));
      }
    }
  }, [swatchAxis, imageFor, selection, index]);

  const rafRef = React.useRef(0);
  const handleScroll = React.useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      onScroll();
    });
  }, [onScroll]);
  React.useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const formRef = React.useRef<HTMLElement | null>(null);
  const toForm = React.useCallback(() => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    // Focus after the smooth scroll settles; focusing immediately would fight it.
    window.setTimeout(() => {
      document.getElementById("lp-fullName")?.focus({ preventScroll: true });
    }, 420);
  }, []);

  /*
    Tap opens the form; drag pans the strip.

    A swipe ENDS in a click event, so without this guard every attempt to look
    at the next photo would fling the customer into the form — the single most
    infuriating thing this page could do. A pointer that travelled more than
    8px, or was held longer than 600ms, was a swipe or a long-press, not a tap.
  */
  const gesture = React.useRef({ x: 0, y: 0, t: 0, moved: false });
  const onPointerDown = (e: React.PointerEvent) => {
    gesture.current = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (Math.abs(e.clientX - g.x) > 8 || Math.abs(e.clientY - g.y) > 8) g.moved = true;
  };
  const onSlideClick = () => {
    if (!page.flags.tapToForm) return;
    const g = gesture.current;
    if (g.moved || Date.now() - g.t > 600) return;
    toForm();
  };

  const money = (m: Parameters<typeof formatMoney>[0]) => formatMoney(m, page.locale);
  const unit = sku?.price;
  const compare = sku?.compareAtPrice;
  const lineTotal =
    unit && { ...unit, amount: mulMinor(unit.amount, qty) };
  const saving =
    unit && compare ? { ...unit, amount: subMinor(compare.amount, unit.amount) } : null;

  const offerCard = (
    <section className="lp-card" aria-label={page.title}>
      {/* ── gallery ── */}
      <div className="lp-gal">
        {page.badge ? <span className="lp-flag lp-num">{page.badge}</span> : null}

        <div
          className="lp-gal-track"
          ref={trackRef}
          onScroll={handleScroll}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
        >
          {page.images.map((img, i) => (
            <button
              key={img.url}
              type="button"
              className="lp-slide"
              onClick={onSlideClick}
              aria-label={page.flags.tapToForm ? `${img.alt} — ${copy.tapHint}` : img.alt}
              // Only the LCP image is eager; the rest wait until swiped to.
              tabIndex={page.flags.tapToForm ? 0 : -1}
            >
              <SmartImg
                src={img.url}
                alt={img.alt}
                width={img.width}
                height={img.height}
                // SmartImg turns this into eager + fetchPriority=high; every
                // other slide stays lazy until it is swiped to.
                priority={i === 0}
              />
            </button>
          ))}
        </div>

        <button
          type="button"
          className="lp-gal-nav"
          data-dir="prev"
          aria-label={copy.previous}
          onClick={() => goTo(Math.max(0, slide - 1))}
        >
          <ChevronIcon dir="prev" />
        </button>
        <button
          type="button"
          className="lp-gal-nav"
          data-dir="next"
          aria-label={copy.next}
          onClick={() => goTo(Math.min(page.images.length - 1, slide + 1))}
        >
          <ChevronIcon dir="next" />
        </button>

        {page.flags.tapToForm ? (
          <span className="lp-tap-hint">
            <TapIcon />
            {copy.tapHint}
          </span>
        ) : null}

        <div className="lp-dots" aria-hidden="true">
          {page.images.map((img, i) => (
            <i key={img.url} data-on={i === slide ? "1" : undefined} />
          ))}
        </div>
      </div>

      {/* ── rail: photo strip AND variety picker, one control ── */}
      {page.flags.rail ? (
        swatchAxis ? (
          <div className="lp-rail" role="group" aria-label={swatchAxis.label || copy.colorGroup}>
            {swatchAxis.values.map((v) => {
              const out = !isAvailable(index, selection, swatchAxis.key, v.value);
              const img = page.images[imageFor(swatchAxis.key, v.value)];
              return (
                <button
                  key={v.value}
                  type="button"
                  className="lp-thumb"
                  aria-pressed={selection[swatchAxis.key] === v.value}
                  data-out={out ? "1" : undefined}
                  title={out ? `${v.label} — ${copy.outOfStock}` : v.label}
                  onClick={() => choose(swatchAxis.key, v.value)}
                >
                  <span className="lp-thumb-img">
                    {img ? (
                      <SmartImg src={img.url} alt="" loading="lazy" />
                    ) : (
                      <span style={{ background: v.hex ?? "var(--lp-sunk)" }} />
                    )}
                  </span>
                  {/* A swatch always carries its name: a colour with no name is
                      unusable to a customer describing it on the phone. */}
                  <span className="lp-thumb-name">{v.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="lp-rail">
            {page.images.map((img, i) => (
              <button
                key={img.url}
                type="button"
                className="lp-thumb"
                aria-pressed={i === slide}
                onClick={() => goTo(i)}
              >
                <span className="lp-thumb-img">
                  <SmartImg src={img.url} alt="" loading="lazy" />
                </span>
              </button>
            ))}
          </div>
        )
      ) : null}

      {/* ── title, extra axes, price ── */}
      <div className="lp-head">
        <h1 className="lp-title">{page.title}</h1>

        {otherAxes.map((axis) => (
          <AxisRow
            key={axis.key}
            axis={axis}
            selection={selection}
            index={index}
            onChoose={choose}
          />
        ))}

        {swatchAxis ? (
          <p className="lp-chosen">
            {copy.chosen}:{" "}
            <b>
              {swatchAxis.values.find((v) => v.value === selection[swatchAxis.key])?.label}
              {sku && !sku.inStock ? ` — ${copy.outOfStock}` : ""}
            </b>
          </p>
        ) : null}

        <p className="lp-price">
          {unit ? <span className="lp-price-now lp-num">{money(unit)}</span> : null}
          {compare ? <span className="lp-price-was lp-num">{money(compare)}</span> : null}
          {saving && Number(saving.amount) > 0 ? (
            <span className="lp-price-save lp-num">
              {copy.save} {money(saving)}
            </span>
          ) : null}
        </p>
      </div>

      {trust}
    </section>
  );

  const formCard = (
    <OrderForm
      page={page}
      copy={copy}
      sku={sku}
      qty={qty}
      onQty={setQty}
      lineTotal={lineTotal}
      sectionRef={formRef}
    />
  );

  return (
    <>
      <div className="lp-grid">
        <div className="lp-col-a">{page.flags.formFirst ? formCard : offerCard}</div>
        <div className="lp-col-b lp-stack">
          {page.flags.formFirst ? offerCard : formCard}
          {reviews}
          {details}
        </div>
      </div>

      {page.flags.stickyBar ? (
        <div className="lp-bar">
          <div className="lp-bar-in">
            <span className="lp-bar-price">
              <b className="lp-num">{lineTotal ? money(lineTotal) : ""}</b>
              {page.freeShipping ? <span>{copy.barNote}</span> : null}
            </span>
            <button type="button" className="lp-bar-cta" onClick={toForm}>
              <CartIcon />
              {copy.barCta}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** A non-swatch axis: label and values share one line. */
function AxisRow({
  axis,
  selection,
  index,
  onChoose,
}: {
  axis: VarietyGroup;
  selection: Record<string, string>;
  index: ReturnType<typeof indexOf<LandingSku>>;
  onChoose: (key: string, value: string) => void;
}) {
  return (
    <div className="lp-axis" role="group" aria-label={axis.label}>
      <span className="lp-axis-lbl">{axis.label}</span>
      {axis.values.map((v) => {
        const out = !isAvailable(index, selection, axis.key, v.value);
        return (
          <button
            key={v.value}
            type="button"
            className={cn("lp-chip")}
            aria-pressed={selection[axis.key] === v.value}
            data-out={out ? "1" : undefined}
            // Deliberately NOT `disabled`: an unreachable value is still a
            // legitimate thing to click — the click repairs the other axes.
            onClick={() => onChoose(axis.key, v.value)}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );
}

/*
  Money arithmetic in minor units.
  `Money.amount` is a decimal STRING precisely so it is never float-multiplied:
  433.50 * 3 in binary floating point is 1300.4999999999998, and a total that
  renders one fil under the sum of its parts is a dispute with a customer
  standing at the door holding cash. Two-decimal integers are exact.
*/
function toMinor(amount: string): number {
  const neg = amount.trim().startsWith("-");
  const [i, f = ""] = amount.replace("-", "").split(".");
  const minor = Number(i) * 100 + Number((f + "00").slice(0, 2));
  return neg ? -minor : minor;
}
function fromMinor(n: number): string {
  const s = (Math.abs(n) / 100).toFixed(2);
  return n < 0 ? `-${s}` : s;
}
function mulMinor(amount: string, by: number): string {
  return fromMinor(toMinor(amount) * by);
}
function subMinor(a: string, b: string): string {
  return fromMinor(toMinor(a) - toMinor(b));
}
