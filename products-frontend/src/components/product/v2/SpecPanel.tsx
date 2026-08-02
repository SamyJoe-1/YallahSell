"use client";

import * as React from "react";
import DOMPurify from "isomorphic-dompurify";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { ProductDetail } from "@/lib/catalog";

/**
 * Description + specifications — prose, not a panel.
 *
 * THE CARD IS GONE ON PURPOSE. v1 wrapped this in a bordered container with a
 * titled header bar and an icon tile, because the description "kept getting
 * missed entirely". That fixed the visibility problem by spending ~120px and
 * adding one more rounded grey box to a page that already read as a stack of
 * them. Here the visibility comes from a 2px accent spine and a real heading
 * instead of a frame — the copy still announces itself, and the block costs
 * about half the height.
 *
 * The accent spine is deliberate counterpoint: the deal sheet below carries a
 * brand→accent gradient spine, so reference material gets the accent end of the
 * same idea. One vocabulary, two registers.
 *
 * COLLAPSING IS CONDITIONAL. Long copy is clamped to two lines, but a "Show
 * more" under three lines of text is pure friction — it hides nothing and costs
 * a click — so the control only exists past LONG_DESCRIPTION chars or when
 * there are specs/varieties behind it.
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
  const hasExtras = product.specs.length > 0 || product.varieties.length > 0;
  // Something has to be behind the toggle for it to be worth rendering.
  const collapsible = clampable || hasExtras;

  const hasBody =
    Boolean(product.description) ||
    product.specs.length > 0 ||
    product.varieties.length > 0;
  if (!hasBody) return null;

  return (
    <section
      className={cn("relative ps-3.5", className)}
      aria-label={t("product.about")}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 start-0 w-[2px] rounded-full bg-[image:var(--accent-grad)]"
      />

      <h2 className="flex items-center gap-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.1em] text-[var(--text-heading)]">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-3.5 w-3.5 text-[var(--color-accent-600)]"
          aria-hidden="true"
        >
          <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H15l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5Z" />
          <path d="M14.5 3v5H20" />
          <path d="M8 13h8M8 17h5" />
        </svg>
        {t("product.about")}
      </h2>

      {description && (
        <div
          className={cn(
            "mt-1.5 text-[13px] leading-relaxed text-[var(--text-body)]",
            clampable && !open && "line-clamp-2",
            "[&_a]:text-[var(--brand)] [&_a]:underline",
          )}
          dangerouslySetInnerHTML={{ __html: descriptionHtml }}
        />
      )}

      {/* A text control, not a bordered button: it continues the sentence it
          reveals rather than announcing itself as a widget. */}
      {collapsible && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="product-about-more"
          className="mt-1 inline-flex items-center gap-1 rounded-[var(--radius-xs)] text-[11.5px] font-bold text-[var(--brand)] transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
        >
          {open ? t("product.showLess") : t("product.showMore")}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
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
      )}

      {/* Kept MOUNTED rather than unmounted when closed: the browser can still
          find this with Ctrl+F and a crawler always sees it in the markup. */}
      <div
        id="product-about-more"
        className={cn("pt-2", open && hasExtras ? "" : "hidden")}
      >
        {product.varieties.length > 0 && (
          <dl className="flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-2">
            {product.varieties.map((g) => (
              <div
                key={g.key}
                className="grid grid-cols-[86px_minmax(0,1fr)] items-start gap-3 max-sm:grid-cols-1 max-sm:gap-1"
              >
                <dt className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-faint)]">
                  {g.label}
                </dt>
                <dd className="flex flex-wrap items-center gap-1.5">
                  {g.values.map((v) =>
                    g.kind === "swatch" && v.hex ? (
                      <span
                        key={v.value}
                        title={v.label}
                        className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-body)]"
                      >
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-3.5 rounded-full border border-black/10 dark:border-white/15"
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
                        className="text-[11.5px] text-[var(--text-body)] after:mx-1.5 after:text-[var(--text-faint)] after:content-['·'] last:after:content-['']"
                      >
                        {v.label}
                      </span>
                    ),
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {product.specs.length > 0 && (
          <dl className="mt-2 grid gap-x-6 gap-y-1 border-t border-[var(--border-subtle)] pt-2 sm:grid-cols-2">
            {product.specs.map((s, i) => (
              <div
                key={`${s.key}-${i}`}
                className="flex items-baseline justify-between gap-3 border-b border-dashed border-[var(--border-subtle)] pb-1"
              >
                <dt className="text-[11.5px] text-[var(--text-faint)]">{s.key}</dt>
                <dd className="text-[11.5px] font-semibold text-[var(--text-body)]">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
