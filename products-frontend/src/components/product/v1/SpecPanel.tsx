"use client";

import * as React from "react";
import DOMPurify from "isomorphic-dompurify";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { ProductDetail } from "@/lib/catalog";

/**
 * Description + specifications, collapsed by default.
 *
 * COLLAPSING IS CONDITIONAL. The reference gives a third of the fold to prose a
 * seller reads once and never again, so long copy is clamped to two lines. But
 * a "Show more" under three lines of text is pure friction — it hides nothing
 * and costs a click — so the control only exists past LONG_DESCRIPTION chars.
 * Short descriptions simply render in full.
 *
 * The control sits BELOW the prose, where the text runs out, rather than in the
 * header: a disclosure button reads as the continuation of what you were just
 * reading, not as a header action.
 *
 * The varieties block here is INFORMATIONAL: the full inventory of what the
 * product comes in, across every country. That is a different question from the
 * picker's, which is "what can I buy, in this country, right now" — so it shows
 * every value, is not selectable, and never dims anything.
 */
export function SpecPanel({
  product,
  className,
}: {
  product: ProductDetail;
  className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);

  // Roughly four lines at this measure. Below it, clamping saves nothing and
  // the toggle is noise.
  const LONG_DESCRIPTION = 260;
  const description = product.description ?? "";
  // Length is judged on the rendered text, not the markup — a short caption
  // wrapped in a few tags shouldn't trigger the clamp.
  const descriptionText = description.replace(/<[^>]+>/g, "");
  const clampable = descriptionText.length > LONG_DESCRIPTION;
  // Sellers write this in a plain textarea: most of it is bare text with
  // newlines, some of it has hand-typed HTML tags. Convert newlines to <br>
  // before sanitizing so both styles render as intended, then strip anything
  // that isn't safe to inject (scripts, event handlers, etc.) — this is
  // public-facing markup with no auth in front of it.
  const descriptionHtml = React.useMemo(
    () =>
      DOMPurify.sanitize(description.replace(/\n/g, "<br/>"), {
        ALLOWED_TAGS: [
          "b", "strong", "i", "em", "u", "s", "br", "p", "ul", "ol", "li",
          "a", "span", "h3", "h4",
        ],
        ALLOWED_ATTR: ["href", "target", "rel"],
      }),
    [description],
  );
  const hasExtras =
    product.specs.length > 0 || product.varieties.length > 0;
  // Something has to be behind the toggle for it to be worth rendering.
  const collapsible = clampable || hasExtras;

  const hasBody =
    Boolean(product.description) ||
    product.specs.length > 0 ||
    product.varieties.length > 0;
  if (!hasBody) return null;

  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]",
        className,
      )}
      aria-label={t("product.about")}
    >
      {/* A titled bar with an icon, not a faint uppercase micro-label. The
          description kept getting missed entirely because its heading read as a
          caption; this makes "About this product" an unmistakable section. */}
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
          {t("product.about")}
        </h2>
      </div>

      {description && (
        <div
          className={cn(
            "px-4 pt-3 text-[13px] leading-relaxed text-[var(--text-body)]",
            // When nothing follows the prose, the paragraph is the last thing in
            // the card and needs its own bottom padding — otherwise the text sits
            // flush against the border. When a disclosure button follows, it owns
            // the bottom spacing, so the paragraph stays tight to avoid a double gap.
            collapsible ? "pb-1" : "pb-4",
            clampable && !open && "line-clamp-2",
            "[&_a]:text-[var(--brand)] [&_a]:underline",
          )}
          dangerouslySetInnerHTML={{ __html: descriptionHtml }}
        />
      )}

      {/* Below the prose, not in the header — the control continues the text it
          reveals. `pb-4` on the panel guarantees it never sits flush against
          the frame, which is what made the old placement feel cramped. */}
      {collapsible && (
        <div className="px-4 pb-4 pt-2.5">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="product-about-more"
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border border-[var(--border)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--text-body)] transition hover:border-[var(--brand)] hover:text-[var(--brand)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
          >
            {open ? t("product.showLess") : t("product.showMore")}
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={cn(
                "h-3 w-3 transition-transform duration-200",
                open && "rotate-180",
              )}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
      )}

      {/* Kept MOUNTED rather than unmounted when closed: the browser can still
          find this with Ctrl+F and a crawler always sees it in the markup. */}
      <div
        id="product-about-more"
        className={cn("px-4 pb-4", open && hasExtras ? "" : "hidden")}
      >
        {product.varieties.length > 0 && (
          <>
            <h3 className="pb-2 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
              {t("product.optionsAvailable")}
            </h3>
            <dl className="flex flex-col gap-2 border-b border-[var(--border-subtle)] pb-3">
              {product.varieties.map((g) => (
                <div
                  key={g.key}
                  className="grid grid-cols-[8rem_minmax(0,1fr)] items-start gap-3 max-sm:grid-cols-1 max-sm:gap-1"
                >
                  <dt className="text-[12px] font-semibold text-[var(--text-body)]">
                    {g.label}
                  </dt>
                  <dd className="flex flex-wrap items-center gap-1.5">
                    {g.values.map((v) =>
                      g.kind === "swatch" && v.hex ? (
                        <span
                          key={v.value}
                          title={v.label}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] py-0.5 pe-2 ps-0.5 text-[11.5px] text-[var(--text-body)]"
                        >
                          <span
                            aria-hidden="true"
                            className="h-4 w-4 rounded-full border border-black/10 dark:border-white/15"
                            style={{
                              background: v.hex2
                                ? `linear-gradient(135deg, ${v.hex} 50%, ${v.hex2} 50%)`
                                : v.hex,
                            }}
                          />
                          {v.label}
                        </span>
                      ) : (
                        <span
                          key={v.value}
                          className="rounded-[var(--radius-xs)] border border-[var(--border)] px-2 py-0.5 text-[11.5px] text-[var(--text-body)]"
                        >
                          {v.label}
                        </span>
                      ),
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}

        {product.specs.length > 0 && (
          <>
            <h3 className="pb-2 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--text-faint)]">
              {t("product.specs")}
            </h3>
            <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {product.specs.map((s, i) => (
                <div
                  key={`${s.key}-${i}`}
                  className="flex items-baseline justify-between gap-3 border-b border-dashed border-[var(--border-subtle)] pb-1"
                >
                  <dt className="text-[12px] text-[var(--text-faint)]">
                    {s.key}
                  </dt>
                  <dd className="text-[12px] font-semibold text-[var(--text-body)]">
                    {s.value}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
    </section>
  );
}
