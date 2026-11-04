import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { requestMeta } from '../auth/decorators/current-user.decorator';
import { LandingPublicService } from './landing.public.service';
import { LandingFunnelService } from './landing.funnel.service';
import { LandingStoreService } from './landing.store.service';
import { LandingStoreDomainService } from './landing.store-domain.service';
import {
  StoreHostModel,
  StoreOrderInput,
  StoreOrderResultModel,
  StorePublicModel,
  StoreSitemapEntryModel,
  StorefrontAccessModel,
} from './landing.store.models';
import { LandingStoreCheckoutService } from './landing.store-checkout.service';
import { LandingSafetyService } from './landing.safety.service';
import { ReportStoreInput } from './landing.safety.models';
import {
  LandingLeadInput,
  LandingOrderInput,
  LandingOrderResultModel,
  LandingPublicModel,
} from './landing.models';

/**
 * The CUSTOMER-facing surface. Deliberately unguarded.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THERE IS NO `@UseGuards` HERE, AND WHY THAT IS SAFE
 * ═════════════════════════════════════════════════════════════════════════════
 * Guards are opt-in per resolver in this codebase (see `CatalogResolver`, which
 * serves the whole public storefront the same way). Both operations below are
 * meant to be reachable by a stranger with no account — that is what a landing
 * page IS.
 *
 * What makes it safe is not a guard, it is the shape of what these two can
 * touch:
 *
 *   • `landingPage` returns `LandingPublicModel`, a class that carries no
 *     seller economics at all — no trader price, no floor, no commission, no
 *     merchant id, no status. It is a SEPARATE class from the dashboard's, with
 *     no inheritance between them, precisely so that no field can arrive here
 *     by being added to a shared parent.
 *   • It answers `null` identically for an unknown slug and for a pending,
 *     rejected or archived one, so it cannot be used to discover draft URLs.
 *   • `submitLandingOrder` accepts a SKU code and a quantity and derives every
 *     amount server-side; it is idempotent in the database; and it is rate
 *     limited per IP and per page.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THIS FILE IS A SECURITY BOUNDARY
 * ═════════════════════════════════════════════════════════════════════════════
 * Anything added to this resolver is added to the open internet. A new query
 * here needs the same three answers as the two above: what can a stranger read,
 * what can a stranger cause, and how fast can they do it.
 */
@Resolver()
export class LandingPublicResolver {
  constructor(
    private readonly service: LandingPublicService,
    private readonly funnel: LandingFunnelService,
    private readonly stores: LandingStoreService,
    private readonly checkout: LandingStoreCheckoutService,
    private readonly domains: LandingStoreDomainService,
    private readonly safety: LandingSafetyService,
  ) {}

  /**
   * 090 — which store a Host header serves (the storefront proxy asks, once
   * per host per minute). READS a slug + canonical URL that the host itself
   * already reveals by serving the store. Null for unknown hosts. CAUSES
   * nothing. Cached whole, negatives included (6h, `lp` namespace), so a
   * stranger cycling random hosts costs one Redis GET each.
   */
  @Query(() => StoreHostModel, { nullable: true })
  storeHost(@Args('host') host: string): Promise<StoreHostModel | null> {
    return this.domains.resolveHost(host);
  }

  /**
   * 084 — the store's cart checkout. CAUSES up to one order per order type in
   * the cart, priced server-side, idempotent per checkout key, rate limited
   * like the single-page form. Reads nothing back but the new order ids.
   */
  @Mutation(() => StoreOrderResultModel)
  submitStoreOrder(
    @Args('input') input: StoreOrderInput,
    @Context() ctx: { req: Parameters<typeof requestMeta>[0] },
  ): Promise<StoreOrderResultModel> {
    const { ip, country } = requestMeta(ctx.req);
    return this.checkout.submit(input, { ip: ip ?? null, country });
  }

  /* ── 083 ───────────────────────────────────────────────────────────────────
   * Three more doors onto the open internet. The three answers for each:
   *
   *   store              READS a seller's live store: name, tagline and the
   *                      same public card fields his landing pages already
   *                      publish. Null for unknown and switched-off alike.
   *                      Cached whole (6h, `lp` namespace).
   *   trackLandingView   CAUSES one counter increment in process memory. Bots
   *                      dropped, 60/min/IP, unknown page ids insert nothing.
   *                      Never touches MySQL on the request.
   *   captureLandingLead CAUSES one upserted row per form instance (UUID key),
   *                      only on an approved page, 30/min/IP. Reads nothing
   *                      back — it answers true/false and nothing else, so it
   *                      cannot be used to look up somebody's lead.
   * ───────────────────────────────────────────────────────────────────────── */

  /**
   * 103 — "Report this store". CAUSES one row in `store_abuse_reports`.
   * Bot-checked, 5/hour/IP, answers `true` for unknown stores too (no slug
   * probing). READS nothing back.
   */
  @Mutation(() => Boolean)
  reportStore(
    @Args('input') input: ReportStoreInput,
    @Context() ctx: { req: Parameters<typeof requestMeta>[0] },
  ): Promise<boolean> {
    const { ip, country } = requestMeta(ctx.req);
    return this.safety.report(input, { ip: ip ?? null, country });
  }

  @Query(() => StorePublicModel, { nullable: true })
  store(@Args('slug') slug: string): Promise<StorePublicModel | null> {
    return this.stores.publicStore(slug);
  }

  /**
   * 104 — which visitor countries may see a store (or a landing page's
   * store). READS a list the store's own 404 behaviour already reveals.
   * CAUSES nothing. Cached whole; the storefront gate memoises it 60s.
   */
  @Query(() => StorefrontAccessModel)
  storefrontAccess(
    @Args('store', { nullable: true }) store?: string,
    @Args('landing', { nullable: true }) landing?: string,
  ): Promise<StorefrontAccessModel> {
    return this.stores.access(store, landing);
  }

  /** Paths only — the same URLs anyone can already reach. Cached whole. */
  @Query(() => [StoreSitemapEntryModel])
  storeSitemap(): Promise<StoreSitemapEntryModel[]> {
    return this.stores.sitemap();
  }

  @Mutation(() => Boolean)
  trackLandingView(
    @Args('landingPageId') landingPageId: string,
    @Context() ctx: { req: Parameters<typeof requestMeta>[0] },
  ): Promise<boolean> {
    const { ip, userAgent } = requestMeta(ctx.req);
    return this.funnel.view(landingPageId, ip, userAgent);
  }

  @Mutation(() => Boolean)
  captureLandingLead(
    @Args('input') input: LandingLeadInput,
    @Context() ctx: { req: Parameters<typeof requestMeta>[0] },
  ): Promise<boolean> {
    const { ip } = requestMeta(ctx.req);
    return this.funnel.captureLead(input, ip);
  }

  /**
   * One published landing page, or null.
   *
   * `nullable` and not a thrown 404: the storefront turns null into its own
   * not-found render, and an error would be logged as a fault on what is an
   * ordinary outcome — somebody typed a slug wrong.
   */
  @Query(() => LandingPublicModel, { nullable: true })
  landingPage(
    @Args('slug') slug: string,
  ): Promise<LandingPublicModel | null> {
    return this.service.page(slug);
  }

  /**
   * Place a cash-on-delivery order from a landing page.
   *
   * The IP is read off the request rather than accepted as an argument, for the
   * obvious reason: a client-supplied identity is not an identity, and the rate
   * limiter would be defeated by an incrementing header.
   */
  @Mutation(() => LandingOrderResultModel)
  submitLandingOrder(
    @Args('input') input: LandingOrderInput,
    @Context() ctx: { req: Parameters<typeof requestMeta>[0] },
  ): Promise<LandingOrderResultModel> {
    const { ip, country } = requestMeta(ctx.req);
    return this.service.submitOrder(input, { ip: ip ?? null, country });
  }
}
