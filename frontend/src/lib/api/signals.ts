import { gql } from "../graphql";

/**
 * Section "new arrivals" counters — the red pill beside a sidebar toggler and
 * beside a list page's heading.
 *
 * Counts things that arrived in a section FROM OUTSIDE THE STAFF in the last
 * 48 hours and that this viewer has not acknowledged: a self-service sign-up,
 * a merchant's product, an order off an integration. A row an admin created
 * from the dashboard is never counted — see the backend's `signals.types.ts`
 * for why that rule lives in exactly one place.
 */

/** Closed vocabulary — mirrors the API's `SignalSection` enum. */
export type SignalSection = "user" | "product" | "order";

export interface SectionBadge {
  section: SignalSection;
  /** Capped by the API; `capped` says whether the ceiling was hit. */
  count: number;
  capped: boolean;
}

/**
 * The viewer's counters.
 *
 * A section they may not see is ABSENT from the array, not zero — so a caller
 * must treat "no entry" as "render nothing", never as "render 0".
 */
export async function fetchSectionBadges(): Promise<SectionBadge[]> {
  const res = await gql<{ sectionBadges: SectionBadge[] }>(
    `query SectionBadges { sectionBadges { section count capped } }`,
    {},
    { auth: true },
  );
  return res.sectionBadges;
}

/**
 * "I saw it." Clears one section's counter for this viewer only.
 *
 * Returns false when the API refused (the viewer may not see that counter),
 * which the caller should treat as "leave the badge alone" rather than as an
 * error worth a toast — it can only happen if the UI drew a badge it should
 * not have.
 */
export async function dismissSectionBadge(
  section: SignalSection,
): Promise<boolean> {
  const res = await gql<{ dismissSectionBadge: boolean }>(
    `mutation DismissSectionBadge($section: SignalSection!) {
       dismissSectionBadge(section: $section)
     }`,
    { section },
    { auth: true },
  );
  return res.dismissSectionBadge;
}
