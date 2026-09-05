import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { LandingService } from './landing.service';
import {
  LandingDetailModel,
  LandingListArgs,
  LandingPageListModel,
  LandingProductCardModel,
  LandingProductSearchArgs,
  LandingRowModel,
  LandingSeedArgs,
  LandingSeedModel,
  ReviewLandingPageInput,
  SaveLandingPageInput,
} from './landing.models';

/**
 * Stores → Landing Pages, the DASHBOARD surface.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * FIVE GRANTS, AND EACH ONE IS A DIFFERENT TRUST
 * ─────────────────────────────────────────────────────────────────────────────
 *   landing-pages.view    see MY OWN pages. Merchant-held.
 *   landing-pages.manage  build and edit my own. Merchant-held — this IS the
 *                         ordinary use of the screen. A brand-new page lands in
 *                         `pending`; an edit to one already live lands as a
 *                         draft on it instead, and the page stays exactly as
 *                         public as it was.
 *   landing-pages.viewAll see and act on EVERYBODY's. Staff only, and the only
 *                         key that widens scope. The decision lives in
 *                         `LandingService.scopeFor`, in one place.
 *   landing-pages.review  approve / reject / send back. This is the act of
 *                         putting a URL on the public web under our name — or
 *                         taking one off while it is spending somebody's ad
 *                         budget. Not the same trust as editing a page.
 *   landing-pages.publish save straight to `approved`, skipping the queue.
 *                         Separate from `.review` so "may approve what others
 *                         wrote" and "may publish with nobody reading it" can
 *                         be granted apart.
 *
 * ▲ NOTHING ON THIS RESOLVER IS PUBLIC. The customer-facing query lives in
 *   `LandingPublicResolver`, which returns a different model class on purpose —
 *   see the header of `landing.models.ts`.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class LandingResolver {
  constructor(private readonly service: LandingService) {}

  @Query(() => LandingPageListModel)
  @Permissions('landing-pages.view')
  landingPages(
    @Args() args: LandingListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingPageListModel> {
    return this.service.list(args, me.id);
  }

  @Query(() => LandingDetailModel)
  @Permissions('landing-pages.view')
  landingPageDetail(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingDetailModel> {
    return this.service.detail(id, me.id);
  }

  /**
   * Step 2's card wall, server-filtered.
   *
   * A query and not a client-side filter over "all products": the legal set is
   * the intersection of market, country, ownership and approval status, and
   * only the server can be trusted to compute it. Bounded server-side, with no
   * page and no total — the owner's ruling for this screen, and it is also what
   * keeps the expensive half of a paged query off it.
   */
  @Query(() => [LandingProductCardModel])
  @Permissions('landing-pages.manage')
  landingProductPicker(
    @Args() args: LandingProductSearchArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingProductCardModel[]> {
    return this.service.productSearch(args, me.id);
  }

  /**
   * Step 4's starting point: the whole page pre-filled from the product.
   *
   * Composed on the SERVER because the seed reads trader prices, floors and
   * markup bands. Shipping those to a browser so it could derive the same
   * defaults would put every seller's cost basis in a network tab.
   */
  @Query(() => LandingSeedModel)
  @Permissions('landing-pages.manage')
  landingPageSeed(
    @Args() args: LandingSeedArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingSeedModel> {
    return this.service.seed(args, me.id);
  }

  /**
   * Create or update.
   *
   * ONE mutation for both, because they enforce one identical set of rules.
   * Editing a page that is still `pending`/`rejected` writes straight to it, as
   * a create does. Editing one that is already `approved` is different: unless
   * the caller both asked to publish AND holds `landing-pages.publish`, the
   * edit lands as a DRAFT — the page keeps serving its last approved content
   * until a reviewer approves the draft (`reviewLandingPage`), it never goes
   * offline for having been edited. `input.publish` is refused without
   * `landing-pages.publish` rather than silently downgraded.
   */
  @Mutation(() => LandingRowModel)
  @Permissions('landing-pages.manage')
  saveLandingPage(
    @Args('input') input: SaveLandingPageInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingRowModel> {
    return this.service.save(input, me.id);
  }

  /** Approve or reject a submitted page. */
  @Mutation(() => LandingRowModel)
  @Permissions('landing-pages.review')
  reviewLandingPage(
    @Args('input') input: ReviewLandingPageInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingRowModel> {
    return this.service.review(input, me.id);
  }

  /**
   * Send a LIVE page back to the queue.
   *
   * Its own mutation and not a `reviewLandingPage(status: pending)`, because it
   * is the only one of the three that takes a URL off the public web while ads
   * are still pointing at it. A caller has to ask for that specifically.
   */
  @Mutation(() => LandingRowModel)
  @Permissions('landing-pages.review')
  reopenLandingPage(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingRowModel> {
    return this.service.reopen(id, me.id);
  }
}
