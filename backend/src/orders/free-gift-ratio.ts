/**
 * The free-gift funding ratio (044). PURE — no Prisma, no I/O.
 *
 * A free gift is funded out of the order's lift profit, so it is capped against
 * the up-sell it came with: **2 up-sell UNITS earn 1 free-gift unit.** An order
 * with no up-sell may carry no gift at all (`floor(0 / 2) === 0`).
 *
 * This is enforced server-side in `OrderItemsService` (add and qty-raise) and
 * mirrored by the "Add gift" button's visibility on the order page. Keeping the
 * arithmetic here means both call sites — and the test — read one copy of it.
 */

/** How many free-gift units an order carrying `upSellUnits` up-sell units may hold. */
export function giftUnitsAllowed(upSellUnits: number): number {
  return Math.floor(Math.max(0, upSellUnits) / 2);
}

/**
 * `null` when `giftUnitsAfter` is within the allowance for `upSellUnits`, else a
 * ready-to-throw sentence.
 */
export function giftRatioError(
  upSellUnits: number,
  giftUnitsAfter: number,
): string | null {
  const allowed = giftUnitsAllowed(upSellUnits);
  if (giftUnitsAfter <= allowed) return null;
  return upSellUnits === 0
    ? 'A free gift needs up-sell units to fund it — add an up-sell first'
    : `This order allows ${allowed} free-gift unit(s) (2 up-sell units each); ` +
        `it has ${upSellUnits} up-sell unit(s)`;
}
