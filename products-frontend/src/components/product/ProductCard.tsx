"use client";

/**
 * Product card templates.
 *
 * The catalog deliberately has MORE THAN ONE card, because the sections it
 * appears in are selling different things:
 *
 *  `default` — template 1, used by the Top Selling rail and browse grids.
 *      1:1 thumbnail, badge floating top-start, one-line ellipsised title.
 *      Nothing else: in a moving rail, extra text is noise.
 *
 *  `limited` — template 2, used by the Limited section. Same product, urgent
 *      framing: a discount medallion, the price PAIR (was / now) as the loudest
 *      element on the card, and a warm border that separates it from the calm
 *      grid above it.
 *
 *  `list`  — one product per row, for the All Products list view toggle.
 *      Horizontal: thumbnail on the start edge, title + meta + price stacked.
 *
 * Images carry `draggable={false}` everywhere on purpose. Inside the marquee a
 * native image drag hijacks the pointer stream mid-swipe and drags a ghost of
 * the thumbnail instead of moving the rail.
 */
import { LocaleLink as Link } from "@/components/LocaleLink";
import { cn } from "@/lib/cn";
import { formatMoney, type Money, type ProductCard as ProductCardData } from "@/lib/catalog";
import { useI18n, type Locale } from "@/lib/i18n";
import { ProductBadge } from "@/lib/badges";
import { SmartImg } from "@/components/ui/SmartImg";

/**
 * Card-only price tidying. Applies ONLY to cards — never to the product detail
 * page, which prints the exact price through `formatMoney` directly. A card is
 * a browsing signal; the detail page is the number someone acts on.
 *
 *   frac 0.01 – 0.50   →  DOWN to the whole number   (21.01–21.50 → 21)
 *   frac 0.95 – 0.99   →  UP to the next whole       (20.95–20.99 → 21)
 *   frac 0.51 – 0.94   →  UNCHANGED                  (21.60 stays 21.60)
 *
 * The untouched middle band is deliberate: those decimals carry real meaning
 * (21.60 is a price someone chose), while the two edge bands are noise that
 * makes a grid of prices hard to scan.
 *
 * ▲ Rounding DOWN never under-quotes the business here, because a card price
 * is not a checkout price — the detail page and the order both re-read the
 * exact value from the API. If that ever stops being true, this function has
 * to go, not be adjusted.
 *
 * ▲ THE FRACTION IS COMPUTED IN INTEGER CENTS, NOT BY SUBTRACTING FLOATS.
 * `amount - Math.floor(amount)` is wrong at exactly the boundary this function
 * tests. In IEEE-754, 16.01 - 16 = 0.0100000000000006 (passes `>= 0.01`) while
 * 55.01 - 55 = 0.0099999999999980 (FAILS it). That shipped, and produced a
 * catalog where 16.01 rendered as "16" and 55.01 rendered as "55.01" — the
 * same decimal, two different answers, on one screen. Money has two decimal
 * places; converting to an integer count of them makes every comparison exact
 * and the bug unrepresentable.
 */
function roundCardAmount(amount: number): number {
  if (!Number.isFinite(amount)) return amount;

  // One rounding, at the known precision of the value, before any comparison.
  const cents = Math.round(amount * 100);
  const whole = Math.floor(cents / 100);
  const frac = cents - whole * 100; // 0–99, exact

  if (frac >= 1 && frac <= 50) return whole;
  if (frac >= 95) return whole + 1;
  return amount;
}

function formatCardMoney(m: Money, locale: Locale): string {
  return formatMoney({ ...m, amount: String(roundCardAmount(Number(m.amount))) }, locale);
}

/**
 * What a card shows where the price would go when there ISN'T one.
 *
 * A card with a blank price slot reads as a broken card; a card showing "0"
 * reads as free. Both are worse than saying nothing, so this says something
 * useful instead — the product is available, the number comes from a person.
 *
 * The backend decides WHETHER to withhold (017 gate, or a zero/absent price)
 * by omitting `price` entirely — see `toProductCard`. This component only
 * decides how the absence LOOKS, and cannot leak a number it was never sent.
 *
 * Styled as muted text rather than the bold price colour on purpose: it must
 * not compete with the real prices in a grid it sits beside.
 */
function PriceOnRequest({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <span
      className={cn(
        "inline-block font-semibold text-[var(--text-muted)]",
        className,
      )}
    >
      {t("card.priceOnRequest")}
    </span>
  );
}

export type CardVariant = "default" | "limited" | "list";

export function ProductCard({
  product,
  variant = "default",
  className,
}: {
  product: ProductCardData;
  variant?: CardVariant;
  className?: string;
}) {
  if (variant === "limited") return <LimitedCard product={product} className={className} />;
  if (variant === "list") return <ListCard product={product} className={className} />;
  return <DefaultCard product={product} className={className} />;
}

// ── Shared bits ──────────────────────────────────────────────────────────────

function Thumb({
  src,
  alt,
  className,
}: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  if (!src) {
    return (
      <div
        className={cn(
          "grid h-full w-full place-items-center text-3xl text-[var(--text-faint)]",
          className,
        )}
        aria-hidden
      >
        ⬚
      </div>
    );
  }
  return (
    <SmartImg
      src={src}
      alt={alt}
      className={cn(
        "h-full w-full object-cover transition-transform duration-300",
        className,
      )}
    />
  );
}

/** Only ever true when the API sent a genuine, larger compare-at price. */
function hasRealDiscount(p: ProductCardData): boolean {
  return Boolean(
    p.price &&
      p.compareAtPrice &&
      Number(p.compareAtPrice.amount) > Number(p.price.amount),
  );
}

// ── Template 1 ───────────────────────────────────────────────────────────────

function DefaultCard({
  product,
  className,
}: {
  product: ProductCardData;
  className?: string;
}) {
  const { locale } = useI18n();
  return (
    <Link
      href={`/product/${product.slug}`}
      className={cn(
        "group block overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]",
        "transition-all duration-200 hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-[var(--shadow-md)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        className,
      )}
    >
      <div className="relative aspect-square overflow-hidden bg-[var(--surface-muted)]">
        <Thumb src={product.thumbnail} alt={product.title} className="group-hover:scale-[1.05]" />
        {product.badge && (
          <ProductBadge badge={product.badge} locale={locale} className="absolute start-2 top-2" />
        )}
      </div>
      <div className="p-3">
        <h3 className="cs-clamp-1 text-sm font-semibold" title={product.title}>
          {product.title}
        </h3>
        {product.price ? (
          <p className="mt-1 text-sm font-bold text-primary-600 dark:text-primary-300">
            {formatCardMoney(product.price, locale)}
          </p>
        ) : (
          <PriceOnRequest className="mt-1 text-sm" />
        )}
      </div>
    </Link>
  );
}

// ── Template 2 — Limited ─────────────────────────────────────────────────────

function LimitedCard({
  product,
  className,
}: {
  product: ProductCardData;
  className?: string;
}) {
  const { locale } = useI18n();
  const discounted = hasRealDiscount(product);

  return (
    <Link
      href={`/product/${product.slug}`}
      className={cn(
        "group relative block overflow-hidden rounded-[var(--radius-xl)] bg-[var(--surface)]",
        // Neutral at rest, violet on hover. The card previously wore a red
        // border, a red medallion and a red price at once — three alarm
        // signals stacked on a section whose job is to feel desirable. Red is
        // the colour this UI uses for destructive actions and errors, so a
        // whole grid of it reads as "warning", not "hurry". Violet carries the
        // same exclusivity without the flinch, and is distinct from the
        // orange-red Top Selling flame directly above it.
        "border border-[var(--border)] shadow-[0_1px_2px_rgba(0,0,0,.04)]",
        "transition-all duration-200 hover:-translate-y-1 hover:border-[#a855f7]/50 hover:shadow-[0_10px_28px_rgba(168,85,247,.20)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        className,
      )}
    >
      <div className="relative aspect-square overflow-hidden bg-[var(--surface-muted)]">
        <Thumb src={product.thumbnail} alt={product.title} className="group-hover:scale-[1.06]" />

        {product.badge && (
          <ProductBadge badge={product.badge} locale={locale} className="absolute start-2 top-2" />
        )}

        {/* Scrim so the title stays legible over any thumbnail */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent" />
        <h3
          className="cs-clamp-1 absolute inset-x-3 bottom-2.5 text-sm font-bold text-white drop-shadow"
          title={product.title}
        >
          {product.title}
        </h3>
      </div>

      {/*
        The price pair IS the discount message — no medallion, no "SAVE" chip.
        Three ways of saying the same thing competed for the same corner and
        left nowhere for the eye to land. "Was" sits small and struck above
        "now", which is the comparison a shopper already knows how to read.
      */}
      <div className="p-3">
        {discounted && (
          <s className="block text-[11px] leading-tight text-[var(--text-faint)]">
            {formatCardMoney(product.compareAtPrice!, locale)}
          </s>
        )}
        {product.price ? (
          <span className="block text-lg font-extrabold leading-tight text-primary-600 dark:text-primary-300">
            {formatCardMoney(product.price, locale)}
          </span>
        ) : (
          <PriceOnRequest className="text-base leading-tight" />
        )}
      </div>
    </Link>
  );
}

// ── Template 3 — list row ────────────────────────────────────────────────────

function ListCard({
  product,
  className,
}: {
  product: ProductCardData;
  className?: string;
}) {
  const { locale } = useI18n();
  const discounted = hasRealDiscount(product);

  return (
    <Link
      href={`/product/${product.slug}`}
      className={cn(
        "group flex gap-4 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-3",
        "transition-all duration-200 hover:border-primary-300 hover:shadow-[var(--shadow-md)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        className,
      )}
    >
      <div className="relative aspect-square w-24 shrink-0 overflow-hidden rounded-[var(--radius-md)] bg-[var(--surface-muted)] sm:w-32">
        <Thumb src={product.thumbnail} alt={product.title} className="group-hover:scale-[1.05]" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div className="min-w-0">
          {product.badge && (
            // `relative` is required here: this is the one call site that does
            // not position the pill, and the shine layer needs an anchor.
            <ProductBadge
              badge={product.badge}
              locale={locale}
              className="relative mb-1.5"
            />
          )}
          {/* The list row has the width to breathe — two lines, not one. */}
          <h3 className="line-clamp-2 text-sm font-semibold sm:text-base" title={product.title}>
            {product.title}
          </h3>
          <p className="mt-1 cs-clamp-1 text-xs text-[var(--text-muted)]">
            {[product.categoryName, product.countryName].filter(Boolean).join(" · ")}
          </p>
        </div>

        {product.price ? (
          <div className="mt-2 flex items-baseline gap-2">
            {/* One price colour everywhere. A discounted row rendered in the
                destructive red made a good deal look like an error state. */}
            <span className="text-base font-extrabold text-primary-600 dark:text-primary-300 sm:text-lg">
              {formatCardMoney(product.price, locale)}
            </span>
            {discounted && (
              <s className="text-xs text-[var(--text-faint)]">
                {formatCardMoney(product.compareAtPrice!, locale)}
              </s>
            )}
          </div>
        ) : (
          <PriceOnRequest className="mt-2 text-sm sm:text-base" />
        )}
      </div>
    </Link>
  );
}
