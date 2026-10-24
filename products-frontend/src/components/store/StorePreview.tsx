"use client";

import * as React from "react";
import type { Store } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { StoreFrame } from "./StoreFrame";
import { StoreHomeBody } from "./StoreHomeBody";

/**
 * 088 — the dashboard editor's LIVE PREVIEW (`/s/preview`, framed by the
 * editor). It renders the store home with the very components the live store
 * uses (`StoreFrame` + `StoreHomeBody`), from a store document the editor
 * posts in: the saved store merged with the seller's unsaved edits, re-posted
 * on every change. Nothing here is a re-drawing of the storefront.
 *
 * Messages (window.postMessage):
 *   in   { type: "st-preview", store }        draw this document
 *   in   { type: "st-preview-focus", target } scroll to "hero" | section index
 *   out  { type: "st-preview-ready" }         sent on mount; the editor answers
 *                                             with the current document
 *   out  { type: "st-preview-pick", pick }    089 — the seller clicked a part
 *                                             of the page: open its editor
 *
 * 089 — CLICK TO EDIT: hovering a part of the page (header, announcement,
 * banners, any section, footer) outlines it with its name; clicking it tells
 * the editor which group (and which section) to open.
 *
 * TRUST: a message is accepted only from the window that frames this page
 * (`event.source === window.parent`) AND only from an allow-listed origin —
 * the dashboard's. Without both, any site could open this URL and make our
 * domain display a "store" of its choosing. The route also sends
 * `frame-ancestors` (next.config.ts) so only the dashboard can frame it.
 *
 * In the preview, links and buttons do not navigate or add to the shopper's
 * real cart: the page is a picture of the home, not a session in the store.
 */
export function StorePreview({ allowedOrigins }: { allowedOrigins: string[] }) {
  const [store, setStore] = React.useState<Store | null>(null);
  const root = React.useRef<HTMLDivElement | null>(null);
  /** The editor's origin (the one that sent the document) and its labels. */
  const editor = React.useRef<{ origin: string; labels: Record<string, string> } | null>(null);

  React.useEffect(() => {
    if (window.parent === window) return;
    const ok = (e: MessageEvent) => e.source === window.parent && allowedOrigins.includes(e.origin);
    const onMessage = (e: MessageEvent) => {
      if (!ok(e)) return;
      const d = e.data as {
        type?: string;
        store?: Store;
        target?: string | number;
        labels?: Record<string, string>;
      } | null;
      if (d?.type === "st-preview" && d.store && typeof d.store === "object") {
        editor.current = { origin: e.origin, labels: d.labels && typeof d.labels === "object" ? d.labels : {} };
        setStore({ ...d.store, base: `/s/${d.store.slug}` });
      } else if (d?.type === "st-preview-focus" && d.target !== undefined) {
        focus(root.current, String(d.target));
      }
    };
    window.addEventListener("message", onMessage);
    for (const o of allowedOrigins) window.parent.postMessage({ type: "st-preview-ready" }, o);
    return () => window.removeEventListener("message", onMessage);
  }, [allowedOrigins]);

  // Links and buy buttons are inert in the preview (capture phase, so the
  // store's own handlers never run). A click on any editable part of the
  // page is reported to the editor instead; hover outlines that part.
  React.useEffect(() => {
    const el = root.current;
    if (!el) return;
    let tag: HTMLDivElement | null = null;
    let lit: HTMLElement | null = null;
    const clear = () => {
      lit?.classList.remove("st-preview-hover");
      lit = null;
      tag?.remove();
      tag = null;
    };
    const stop = (e: Event) => {
      const t = e.target as HTMLElement | null;
      // Slider arrows, hero dots, tabs and FAQ rows still work: they are how
      // the seller sees every slide, tab and answer.
      const interactive = t?.closest(".st-rs-btn, .st-hero-nav, .st-hero-dots, .st-ptab, summary");
      if (!interactive && t?.closest("a[href], .st-btn, form, button")) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (e.type !== "click" || interactive || !t) return;
      const r = regionOf(t, el, store);
      const ed = editor.current;
      if (r && ed) window.parent.postMessage({ type: "st-preview-pick", pick: r.pick }, ed.origin);
    };
    const over = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      const r = t ? regionOf(t, el, store) : null;
      if (!r) return clear();
      if (r.el !== lit) {
        lit?.classList.remove("st-preview-hover");
        lit = r.el;
        lit.classList.add("st-preview-hover");
      }
      const label = editor.current?.labels[r.label] ?? "";
      if (!label) return;
      if (!tag) {
        tag = document.createElement("div");
        tag.className = "st-preview-tag";
        document.body.appendChild(tag);
      }
      tag.textContent = `✎ ${label}`;
      const box = r.el.getBoundingClientRect();
      tag.style.top = `${Math.max(4, box.top + 6)}px`;
      tag.style.left = `${Math.max(4, box.left + 6)}px`;
    };
    el.addEventListener("click", stop, true);
    el.addEventListener("submit", stop, true);
    el.addEventListener("mouseover", over);
    el.addEventListener("mouseleave", clear);
    window.addEventListener("scroll", clear, { passive: true });
    return () => {
      clear();
      el.removeEventListener("click", stop, true);
      el.removeEventListener("submit", stop, true);
      el.removeEventListener("mouseover", over);
      el.removeEventListener("mouseleave", clear);
      window.removeEventListener("scroll", clear);
    };
  }, [store]);

  if (!store) {
    return (
      <div className="st-preview-wait" aria-busy="true">
        <span />
      </div>
    );
  }
  return (
    <div ref={root}>
      <StoreFrame store={store} preview>
        <StoreHomeBody store={store} copy={storeCopy(store.locale)} preview />
      </StoreFrame>
    </div>
  );
}

type Pick = { panel: string; index?: number };

/**
 * Which editable part of the page an element belongs to. Header → brand,
 * announcement → announcement, footer → social, and inside <main> the
 * top-level block the element sits in, identified by the invisible anchor
 * that precedes it (`data-st-anchor`, emitted only in the preview).
 */
function regionOf(
  t: HTMLElement,
  root: HTMLElement,
  store: Store | null,
): { el: HTMLElement; pick: Pick; label: string } | null {
  if (!root.contains(t)) return null;
  const ann = t.closest<HTMLElement>(".st-announce, .st-th-ticker");
  if (ann) return { el: ann, pick: { panel: "announce" }, label: "announce" };
  const main = root.querySelector<HTMLElement>("main.st-main");
  const head = t.closest<HTMLElement>("header");
  if (head && !main?.contains(head)) return { el: head, pick: { panel: "brand" }, label: "brand" };
  const foot = t.closest<HTMLElement>("footer");
  if (foot) return { el: foot, pick: { panel: "socials" }, label: "socials" };
  if (!main || !main.contains(t)) return null;
  let block: HTMLElement = t;
  while (block.parentElement && block.parentElement !== main) block = block.parentElement;
  if (block.parentElement !== main || block.hasAttribute("data-st-anchor")) return null;
  let a = block.previousElementSibling;
  while (a && !a.hasAttribute("data-st-anchor")) a = a.previousElementSibling;
  const at = a?.getAttribute("data-st-anchor");
  if (at == null) return null;
  if (at === "hero") {
    if (block.querySelector(".st-features") || block.classList.contains("st-features")) {
      return { el: block, pick: { panel: "features" }, label: "features" };
    }
    return { el: block, pick: { panel: "hero" }, label: "hero" };
  }
  const index = Number(at);
  const type = store?.layout.sections[index]?.type ?? "";
  return { el: block, pick: { panel: "sections", index }, label: type };
}

/** Scroll the section after anchor `target` into view and flash an outline on it. */
function focus(root: HTMLElement | null, target: string) {
  const anchor = root?.querySelector<HTMLElement>(`[data-st-anchor="${CSS.escape(target)}"]`);
  const el = anchor?.nextElementSibling as HTMLElement | null;
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  root?.querySelectorAll(".st-preview-focus").forEach((n) => n.classList.remove("st-preview-focus"));
  el.classList.add("st-preview-focus");
  window.setTimeout(() => el.classList.remove("st-preview-focus"), 1600);
}
