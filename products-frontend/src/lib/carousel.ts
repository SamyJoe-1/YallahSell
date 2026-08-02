"use client";

import * as React from "react";

/**
 * Shared mechanics for every looping track in the app (hero banner, product
 * gallery — and anything built next). Not a carousel component: these layouts
 * are deliberately different from one another. What they share is the ONE piece
 * that is genuinely hard to get right, the wrap.
 *
 * ─── THE DOUBLE-SLIDE BUG THIS EXISTS TO KILL ────────────────────────────────
 *
 * A cloned-edge loop wraps like this: the track carries a clone of the first
 * slide after the last one, so 4 → clone(1) animates normally; the moment that
 * transition ends the track is JUMPED to the real slide 1 with the transition
 * switched off, and the transition is switched back on straight after. The jump
 * is between two pixel-identical frames, so nobody sees it.
 *
 * Unless the "straight after" happens before the browser has recalculated
 * style. Every one of these tracks used to do the jump through React state:
 *
 *     setNoAnim(true); setPos(1);              // commit: transform -100%, transition class off
 *     useEffect(() => setTimeout(clear, 0))    // ← puts the transition class back
 *
 * `setTimeout(0)` is a task, and it can (and routinely does) run BEFORE the
 * browser resolves style for the frame React just committed. The engine
 * therefore never observes -100% as a settled value: it goes straight from the
 * -500% it was animating to -100% *with the transition property back on*, and
 * dutifully animates it. That is the phantom second slide right after the wrap
 * — "4 → 1, then 1 → 1 again" — on every slideshow in the app.
 *
 * ─── WHY THIS IS IMPERATIVE AND NOT A HOOK ───────────────────────────────────
 *
 * The obvious repair is to flush style between the two steps and keep the React
 * state dance. Don't. The jump is a single-frame DOM correction that must
 * happen in a fixed order — write, flush, restore — and expressing it as
 * "commit, then a layout effect, then a synchronous re-render" spreads three
 * ordered steps across React's scheduler for no benefit, while coupling the
 * track's ANIMATION to its RENDER cycle. That coupling is how a slideshow ends
 * up not merely wrapping wrong but not advancing at all.
 *
 * So `snapTrack` does the whole correction inline, in the `transitionend`
 * handler, before it returns:
 *
 *   1. kill the transition on the element itself (an inline style beats the
 *      class, so the caller's className never has to change),
 *   2. write the real slide's transform,
 *   3. force a style+layout flush — the READ is the point,
 *   4. hand the transition back.
 *
 * By the time React re-renders with the folded `pos` it writes the identical
 * transform string, so there is nothing to animate and nothing to coordinate.
 * There is no `noAnim` state, no effect, and no way for this to interfere with
 * autoplay.
 */
export function snapTrack(track: HTMLElement | null, percent: number): void {
  if (!track) return;
  // Preserved rather than blanked: a drag in progress owns this inline value.
  const previous = track.style.transition;
  track.style.transition = "none";
  // Byte-identical to what the caller renders, so React's next commit is a
  // no-op on this property.
  track.style.transform = `translate3d(${percent}%, 0, 0)`;
  void track.offsetWidth;
  track.style.transition = previous;
}

/**
 * True only for the track's own transform transition.
 *
 * `transitionend` bubbles. Any transition on any descendant — an image fading
 * in, a hover on an overlay button, a focus ring — reaches the track's handler
 * and used to be read as "the slide finished moving", which fires the wrap
 * logic at an arbitrary moment. Cheap to guard, impossible to debug once it
 * bites.
 */
export function isTrackTransition(
  e: React.TransitionEvent<HTMLElement>,
): boolean {
  return e.target === e.currentTarget && e.propertyName === "transform";
}
