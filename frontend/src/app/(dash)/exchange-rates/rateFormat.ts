/**
 * Display form of a rate: the API sends six fixed decimals ("0.709000"); a
 * reader wants "0.709". Trailing zeros (and a dangling dot) are dropped, so
 * "1.000000" → "1" and "2.600780" → "2.60078". Anything without a decimal
 * point (including the "—" placeholder) passes through untouched.
 *
 * Display only — the stored/sent value keeps its full scale.
 */
export function trimRate(rate: string): string {
  return rate.includes(".") ? rate.replace(/\.?0+$/, "") : rate;
}
