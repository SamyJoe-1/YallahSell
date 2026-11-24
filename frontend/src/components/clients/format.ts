/**
 * `("1234.5", "SAR")` → `"SAR 1,234.50"`. COD / Sales arrive as 2-dp strings in the
 * client's LOCAL currency, with that currency's symbol (or ISO code) beside them.
 */
export function money(v: string | number, symbol: string): string {
  const n = Number(v);
  const body = (Number.isFinite(n) ? n : 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return symbol ? `${symbol} ${body}` : body;
}

/** `n` of `total` as a whole percent; 0 when there is no total. */
export function pct(n: number, total: number): number {
  return total > 0 ? Math.round((n / total) * 100) : 0;
}
