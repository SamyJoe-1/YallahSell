import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { requestMeta } from '../auth/decorators/current-user.decorator';
import { LandingPublicService } from './landing.public.service';
import {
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
  constructor(private readonly service: LandingPublicService) {}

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
    const { ip } = requestMeta(ctx.req);
    return this.service.submitOrder(input, ip ?? null);
  }
}
