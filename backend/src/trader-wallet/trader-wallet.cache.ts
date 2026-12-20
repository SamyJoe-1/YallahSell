import { WALLET_LIST_NS } from '../wallet/wallet.cache';

/**
 * Trader wallet cache policy (140).
 *
 *   keys   `traderw:ov:{sig}`, `traderw:list:{sig}`, `traderw:totals:{sig}`,
 *          `traderw:countries:{traderId}`, `traderw:products:{traderId}`,
 *          `traderw:delivered:{sig}` — stable keys, overwritten in place.
 *   fresh  a stamp inside the value (`getOrLoadStamped`) over three namespaces:
 *            trader-wallet  every write of this module (status, correction,
 *                           withdrawal, due amounts);
 *            wallet-list    bumped by every order status / payment / item change,
 *                           which is also when trader money and pieces move. This
 *                           module only LISTENS to it, it never bumps it;
 *            admincount     trader / product / country-rate edits;
 *            orders-list    `delivered` only: it shows the order's own updated date.
 *   TTL    24h for the unfiltered cards, 6h for the filter combinations. Reclaims space only.
 *   none   one transaction's drawer and the Due Trader dialog (both must show the
 *          state being edited), and every decision inside a mutation.
 */
export const TRADER_WALLET_NS = 'trader-wallet';
export const TRADER_WALLET_STAMP_NS = [
  TRADER_WALLET_NS,
  WALLET_LIST_NS,
  'admincount',
] as const;

export const TRADER_OVERVIEW_TTL = 24 * 60 * 60;
export const TRADER_LIST_TTL = 6 * 60 * 60;

export const traderWalletKey = (
  kind: 'ov' | 'list' | 'totals' | 'countries' | 'products' | 'delivered',
  signature: string | number,
): string => `traderw:${kind}:3:${signature}`;
