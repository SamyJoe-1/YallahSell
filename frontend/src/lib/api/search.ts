import { gql } from "../graphql";

/**
 * The dashboard navbar's omni-search.
 *
 * One query, two bounded lists (≤6 orders + ≤6 products). The backend scopes
 * the order side by `orders.viewAll` and blanks either section the caller has
 * no grant for, so the component renders whatever comes back without its own
 * permission checks.
 *
 * Money stays a STRING (`price`) — DECIMAL(12,2) that must not pass through a
 * double. The box only displays it, never does arithmetic on it.
 */

export interface QuickSearchOrder {
  id: string;
  clientName: string;
  phone: string | null;
  thumbnail: string | null;
}

export interface QuickSearchProduct {
  id: string;
  titleEn: string;
  titleAr: string;
  /** The public storefront's path segment — needed to link a merchant to the
   * marketplace page, which is addressed by slug, never by id. */
  slug: string;
  thumbnail: string | null;
  price: string | null;
}

export interface QuickSearchResult {
  orders: QuickSearchOrder[];
  products: QuickSearchProduct[];
}

export function quickSearch(q: string): Promise<QuickSearchResult> {
  return gql<{ quickSearch: QuickSearchResult }>(
    `query QuickSearch($q: String!) {
       quickSearch(q: $q) {
         orders { id clientName phone thumbnail }
         products { id titleEn titleAr slug thumbnail price }
       }
     }`,
    { q },
    { auth: true },
  ).then((r) => r.quickSearch);
}
