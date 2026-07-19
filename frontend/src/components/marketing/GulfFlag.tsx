/**
 * GCC flags — the official flag artwork from the MIT-licensed `flag-icons`
 * set, vendored into `public/flags/` as static SVGs (no runtime dependency,
 * no external CDN). Served as plain <img> with explicit dimensions so there
 * is no layout shift and no JS cost.
 */
export function GulfFlag({
  code,
  label,
  className,
}: {
  code: string;
  label: string;
  className?: string;
}) {
  return (
    // next/image cannot optimize SVG and would add a loader round-trip for a
    // fixed-size static asset, so a plain <img> is the cheaper correct choice.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/flags/${code}.svg`}
      alt={label}
      width={24}
      height={18}
      loading="eager"
      decoding="async"
      className={
        className ??
        "w-[21px] h-[16px] shrink-0 rounded-[3px] object-cover ring-1 ring-black/10 dark:ring-white/20"
      }
    />
  );
}
