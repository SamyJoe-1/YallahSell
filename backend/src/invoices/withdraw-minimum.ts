import { Prisma } from '../prisma/catalog/generated';

const D = Prisma.Decimal;

/** The smallest withdrawal a merchant may request. */
const MIN_SAR = new D(200);
/** The riyal's peg to the dollar. */
const SAR_PER_USD = new D('3.75');

/**
 * The minimum in the wallet's currency (`src`) and in USD (`base`). A riyal
 * wallet is held to 200 SAR exactly; every other currency to its USD worth.
 */
export function withdrawMinimum(cur: {
  currency: string;
  blendedRate: Prisma.Decimal;
}): { src: Prisma.Decimal; base: Prisma.Decimal } {
  if (cur.currency === 'SAR') {
    return { src: MIN_SAR, base: MIN_SAR.div(cur.blendedRate).toDecimalPlaces(2) };
  }
  const base = MIN_SAR.div(SAR_PER_USD).toDecimalPlaces(2);
  const src =
    cur.currency === 'USD'
      ? base
      : base.mul(cur.blendedRate).toDecimalPlaces(2, D.ROUND_UP);
  return { src, base };
}
