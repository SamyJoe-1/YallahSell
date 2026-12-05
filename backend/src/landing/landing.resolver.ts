import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { LandingService } from './landing.service';
import { LandingLeadsService } from './landing.leads.service';
import { LandingStoreService } from './landing.store.service';
import { LandingStoreDomainService } from './landing.store-domain.service';
import { LandingSafetyService } from './landing.safety.service';
import {
  AbuseBlockArgs,
  AbuseBlockListModel,
  BlockPhoneInput,
  BlockedPhoneArgs,
  BlockedPhoneListModel,
} from './landing.safety.models';
import {
  ConnectStoreDomainInput,
  SaveStoreInput,
  StoreDomainInfoModel,
  StoreCategoriesInput,
  StoreListArgs,
  StoreListModel,
  StorePublicModel,
  StorePagesInput,
  StoreSettingsArgs,
  StoreSettingsModel,
  StoreProtectionInput,
} from './landing.store.models';
import {
  LandingLeadArgs,
  LandingLeadConvertModel,
  LandingLeadListModel,
  LandingDetailModel,
  LandingListArgs,
  LandingPageListModel,
  LandingPickerFiltersModel,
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
  constructor(
    private readonly service: LandingService,
    private readonly leads: LandingLeadsService,
    private readonly stores: LandingStoreService,
    private readonly domains: LandingStoreDomainService,
    private readonly safety: LandingSafetyService,
  ) {}

  /* ── 083 — duplicate, abandoned checkouts, store ───────────────────────── */

  /** Clone a page (A/B test). The copy is new content: it starts `pending`. */
  @Mutation(() => LandingRowModel)
  @Permissions('landing-pages.manage')
  duplicateLandingPage(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingRowModel> {
    return this.service.duplicate(id, me.id);
  }

  @Query(() => LandingLeadListModel)
  @Permissions('landing-pages.view')
  landingLeads(
    @Args() args: LandingLeadArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingLeadListModel> {
    return this.leads.list(args, me.id);
  }

  @Mutation(() => LandingLeadConvertModel)
  @Permissions('landing-pages.manage')
  convertLandingLead(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<LandingLeadConvertModel> {
    return this.leads.convert(id, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('landing-pages.manage')
  dismissLandingLead(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.leads.dismiss(id, me.id);
  }

  @Query(() => StoreSettingsModel)
  @Permissions('landing-pages.view')
  storeSettings(
    @Args() args: StoreSettingsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreSettingsModel> {
    return this.stores.settings(me.id, args.merchantId, args.storeId);
  }

  /**
   * 088 — the editor's live-preview document (the public `Store` shape, for
   * the caller's store or — staff — `merchantId`'s, live or still in review).
   */
  @Query(() => StorePublicModel)
  @Permissions('landing-pages.view')
  storePreview(
    @Args() args: StoreSettingsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StorePublicModel> {
    return this.stores.preview(me.id, args.merchantId, args.storeId);
  }

  @Mutation(() => StoreSettingsModel)
  @Permissions('landing-pages.manage')
  saveStore(
    @Args('input') input: SaveStoreInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreSettingsModel> {
    return this.stores.save(input, me.id);
  }

  /** Delete the store. The custom domain (if any) is released at Cloudflare first. */
  @Mutation(() => Boolean)
  @Permissions('landing-pages.manage')
  async deleteStore(
    @Args() args: StoreSettingsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.domains.remove(me.id, args.merchantId, args.storeId);
    return this.stores.deleteStore(me.id, args.merchantId, args.storeId);
  }

  /* ── 090 — My Store → Domain ──────────────────────────────────────────── */

  @Query(() => StoreDomainInfoModel)
  @Permissions('landing-pages.view')
  storeDomain(
    @Args() args: StoreSettingsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreDomainInfoModel> {
    return this.domains.info(me.id, args.merchantId, args.storeId);
  }

  @Mutation(() => StoreDomainInfoModel)
  @Permissions('landing-pages.manage')
  connectStoreDomain(
    @Args('input') input: ConnectStoreDomainInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreDomainInfoModel> {
    return this.domains.connect(input.hostname, me.id, input.merchantId, input.storeId);
  }

  /** The Check button. At most one real DNS/Cloudflare check per 10s per store. */
  @Mutation(() => StoreDomainInfoModel)
  @Permissions('landing-pages.manage')
  checkStoreDomain(
    @Args() args: StoreSettingsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreDomainInfoModel> {
    return this.domains.check(me.id, args.merchantId, false, args.storeId);
  }

  @Mutation(() => StoreDomainInfoModel)
  @Permissions('landing-pages.manage')
  removeStoreDomain(
    @Args() args: StoreSettingsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreDomainInfoModel> {
    return this.domains.remove(me.id, args.merchantId, args.storeId);
  }

  /** 085 — show/hide + order products on the store, one click at a time. */
  @Mutation(() => Boolean)
  @Permissions('landing-pages.manage')
  setStorePages(
    @Args('input') input: StorePagesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.stores.setPages(input, me.id);
  }

  /** 085 — show/hide + order categories on the store. */
  @Mutation(() => Boolean)
  @Permissions('landing-pages.manage')
  setStoreCategories(
    @Args('input') input: StoreCategoriesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.stores.setCategories(input, me.id);
  }

  /** 086 — staff: every merchant's store. */
  @Query(() => StoreListModel, { name: 'stores' })
  @Permissions('landing-pages.viewAll')
  storesList(@Args() args: StoreListArgs, @CurrentUser() me: AuthContextUser): Promise<StoreListModel> {
    return this.stores.list(args, me.id);
  }

  /* ── 103 — phone blocklist + abuse reports ────────────────────────────── */

  @Query(() => BlockedPhoneListModel)
  @Permissions('landing-pages.view')
  blockedPhones(@Args() args: BlockedPhoneArgs, @CurrentUser() me: AuthContextUser): Promise<BlockedPhoneListModel> {
    return this.safety.blockedPhones(args, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('landing-pages.manage')
  blockPhone(@Args('input') input: BlockPhoneInput, @CurrentUser() me: AuthContextUser): Promise<boolean> {
    return this.safety.block(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('landing-pages.manage')
  unblockPhone(@Args('id', { type: () => ID }) id: string, @CurrentUser() me: AuthContextUser): Promise<boolean> {
    return this.safety.unblock(id, me.id);
  }

  /** 104 — automatic abuse blocks (merchant: own store; staff: any / all). */
  @Query(() => AbuseBlockListModel)
  @Permissions('landing-pages.view')
  abuseBlocks(@Args() args: AbuseBlockArgs, @CurrentUser() me: AuthContextUser): Promise<AbuseBlockListModel> {
    return this.safety.abuseBlocks(args, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('landing-pages.manage')
  liftAbuseBlock(@Args('id', { type: () => ID }) id: string, @CurrentUser() me: AuthContextUser): Promise<boolean> {
    return this.safety.liftAbuseBlock(id, me.id);
  }

  /** 104 — landing-page mode + allowed countries (merchant own / staff any). */
  @Mutation(() => StoreSettingsModel)
  @Permissions('landing-pages.manage')
  setStoreProtection(
    @Args('input') input: StoreProtectionInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreSettingsModel> {
    return this.stores.setProtection(input, me.id);
  }

  /** Staff kill switch — the same trust as taking a landing page off the web. */
  @Mutation(() => Boolean)
  @Permissions('landing-pages.review')
  setStoreActive(
    @Args('merchantId') merchantId: string,
    @Args('active') active: boolean,
    @CurrentUser() me: AuthContextUser,
    @Args('storeId', { nullable: true }) storeId?: string,
  ): Promise<boolean> {
    return this.stores.setActive(merchantId, active, me.id, storeId);
  }

  /** Staff: full access (no review for this merchant's pages) on/off. */
  @Mutation(() => Boolean)
  @Permissions('landing-pages.review')
  setStoreTrusted(
    @Args('merchantId') merchantId: string,
    @Args('trusted') trusted: boolean,
    @CurrentUser() me: AuthContextUser,
    @Args('storeId', { nullable: true }) storeId?: string,
  ): Promise<boolean> {
    return this.stores.setTrusted(merchantId, trusted, me.id, storeId);
  }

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

  /** Country / category options for the picker — merchant-safe (see service). */
  @Query(() => LandingPickerFiltersModel)
  @Permissions('landing-pages.manage')
  landingPickerFilters(): Promise<LandingPickerFiltersModel> {
    return this.service.pickerFilters();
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
