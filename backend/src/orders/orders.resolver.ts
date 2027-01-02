import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { cacheToken } from '../scope/merchant-scope';
import { AppException } from '../common/errors/app.exception';
import { OrdersService, type Viewer } from './orders.service';
import { basketLock, finalPriceLock, type OrderExcludeKey } from './order-status';
import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import { OrderMutationsService } from './order-mutations.service';
import { OrderItemsService } from './order-items.service';
import { FinalPriceRequestsService } from './final-price-requests.service';
import { OrderClientService } from './order-client.service';
import { OrderPickerService } from './order-picker.service';
import { ActorLabelService } from './actor-label.service';
import { OrdersMapper } from './orders.mappers';
import {
  AdminExportService,
  type ExportColumn,
  type ExportFetcher,
} from '../admin/admin.export.service';
import { ExportJobModel } from '../admin/admin.models';
import {
  AddOrderItemInput,
  AdvanceOrderDispatchInput,
  AssignOrdersInput,
  BulkOrderIdsInput,
  BulkTransitionOrdersInput,
  BulkTransitionResultKindGql,
  BulkTransitionResultModel,
  CancelReasonModel,
  LogContactInput,
  OrderAgentOptionModel,
  OrderCapabilitiesModel,
  OrderDetailModel,
  OrderActivityModel,
  OrderStatusFlowEntryModel,
  OrderFilterOptionArgs,
  OrderExportArgs,
  OrderListArgs,
  OrderMarketerOptionModel,
  OrderNeighborsModel,
  OrderPageModel,
  OrderPickerArgs,
  OrderPickerResultModel,
  OrderProductFilterOptionModel,
  OrderSkuFilterOptionModel,
  OrderStatusCountModel,
  OrderMoneySummaryModel,
  OrderTransitionResultModel,
  ProductOptionModel,
  QuickSearchModel,
  SetFinalTotalInput,
  RequestFinalTotalInput,
  DecideFinalTotalRequestInput,
  FinalPriceRequestModel,
  SetPrimaryTotalInput,
  TransitionOrderInput,
  UpdateOrderClientInput,
  UpdateOrderItemInput,
  OrderDeletePreviewModel,
} from './orders.models';

/**
 * Orders.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE PERMISSION MODEL IS SEVEN GRANTS, AND EACH ONE GUARDS A DIFFERENT RISK
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   orders.view            see the queue and one order. Merchants hold it for
 *                          their OWN rows.
 *   orders.viewAll         see EVERYBODY'S. Staff only. The scope decision
 *                          lives in OrdersService.scopeFor and keys off this
 *                          alone — one key that means "mine" for one role and
 *                          "everyone's" for another is how a support agent ends
 *                          up reading a merchant's customer list.
 *   orders.status.advance  move an order forward. The ordinary agent grant.
 *   orders.status.cancel   kill an order. Separate because cancelling is a
 *                          TERMINAL, billable act — a call-center profile
 *                          charges for it — and because "cancelled" is where
 *                          fraud hides.
 *   orders.status.back     the call-center-only correction. Not the same risk
 *                          as advancing, and not available out of logistics.
 *   orders.reset           THE DANGEROUS ONE. It moves stock and money
 *                          BACKWARDS and re-opens the items editor. It is
 *                          deliberately not folded into `.manage`: everyone who
 *                          edits an order should not be able to unwind a
 *                          settled one.
 *   orders.items.edit      change the product lines.
 *   orders.primaryTotal.edit  change the marketer's declared order total.
 *                          Split from items.edit because it moves his profit
 *                          directly without touching a single line.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * NOTHING HERE IS PUBLIC
 * ─────────────────────────────────────────────────────────────────────────────
 * An order carries a customer's name, phone and address. There is no anonymous
 * query on this resolver and there must never be one.
 */
const FAILED_SHIPPING = 'orders.failedShipping.view';

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class OrdersResolver {
  constructor(
    private readonly orders: OrdersService,
    private readonly mutations: OrderMutationsService,
    private readonly items: OrderItemsService,
    private readonly finalRequests: FinalPriceRequestsService,
    private readonly client: OrderClientService,
    private readonly picker: OrderPickerService,
    private readonly authz: AuthzService,
    private readonly mapper: OrdersMapper,
    private readonly labels: ActorLabelService,
    private readonly exports: AdminExportService,
    private readonly inHouse: InHouseMerchantsService,
    private readonly scope: MerchantScopeService,
  ) {}

  /**
   * Resolve the caller's scope once per request.
   *
   * `viewAll` is asked of AuthzService rather than inferred from a role: roles
   * change, and a scope decision derived from one goes stale silently.
   */
  private async viewer(me: AuthContextUser): Promise<Viewer> {
    const canViewAll = await this.authz.hasAll(me.id, ['orders.viewAll']);
    if (canViewAll) return { id: me.id, canViewAll };
    // 127 — an active agency sees its merchants' orders (read-only: it holds
    // no order action key). An INACTIVE agency falls through to "mine".
    const held = await this.authz.getEffectivePermissions(me.id);
    if (held.has('orders.viewAgency')) {
      const sc = await this.scope.resolve(me.id, {
        all: 'orders.viewAll',
        agency: 'orders.viewAgency',
        self: 'orders.view',
      }, held);
      if (sc.kind === 'agency') {
        return { id: me.id, canViewAll: false, agency: { ids: sc.ids, token: cacheToken(sc) } };
      }
    }
    return { id: me.id, canViewAll };
  }

  /**
   * The viewer for LIST-SHAPED reads (queue, status counts, money cards, export,
   * Prev/Next). On top of `viewer()` it applies the in-house partition:
   *
   *   • normal queue (`cold` false/absent) FORCES the exclusion of the
   *     "YallahSell Merchants" accounts — the client cannot opt out of it;
   *   • Cold Orders (`cold` true) shows only those accounts' orders.
   *
   * Only for a `viewAll` caller. A merchant never reaches either partition (his
   * scope is his own rows), and one of the in-house accounts itself signs in as
   * an ordinary merchant, so it gets the plain viewer too. By-id reads (detail,
   * activity, delete preview) use `viewer()` and so work from either list.
   */
  /**
   * STAFF "Agency" filter on the order queue: rewrite `agencyId` into the
   * merchant set (members + the agency itself), intersected with any merchants
   * already picked. Non-staff callers: the field is dropped (an agency is already
   * scoped, a merchant is already himself).
   */
  private async applyAgencyFilter(
    viewer: Viewer,
    args: {
      agencyId?: string;
      merchantId?: string;
      merchantIds?: string[];
      exclude?: OrderExcludeKey[];
    },
  ): Promise<void> {
    const want = args.agencyId;
    args.agencyId = undefined;
    if (!want || !viewer.canViewAll || !/^\d{1,18}$/.test(want)) return;
    const { ids } = await this.scope.idsOfAgency(BigInt(want));
    const set = new Set(ids.map(String));
    const picked = [...(args.merchantIds ?? []), ...(args.merchantId ? [args.merchantId] : [])];
    if (args.exclude?.includes('merchant')) {
      // Excluding: leave out the agency's numbers AND the picked merchants.
      args.merchantId = undefined;
      args.merchantIds = [...new Set([...set, ...picked])];
      return;
    }
    const next = picked.length ? picked.filter((p) => set.has(p)) : [...set];
    // Nothing in common → match nothing (id 0 never exists), never "everything".
    args.merchantId = undefined;
    args.merchantIds = (next.length ? next : ['0']);
  }

  /** queueViewer + the staff Agency filter folded into `args`. */
  private async queueViewerFor(
    me: AuthContextUser,
    args: {
      traderId?: number;
      cold?: boolean | null;
      agencyId?: string;
      merchantId?: string;
      merchantIds?: string[];
      exclude?: OrderExcludeKey[];
    },
  ): Promise<Viewer> {
    // Refused, not ignored: ignoring it would answer with every order.
    if (args.traderId && !(await this.authz.hasAll(me.id, ['traders.view']))) {
      throw AppException.forbidden('You cannot filter by trader.');
    }
    const v = await this.queueViewer(me, args.cold);
    await this.applyAgencyFilter(v, args);
    return v;
  }

  private async queueViewer(
    me: AuthContextUser,
    cold?: boolean | null,
  ): Promise<Viewer> {
    const base = await this.viewer(me);
    // An agency has no in-house partition (spec 4): its set is explicit.
    if (base.agency) return base;
    // An agent (no `viewAll`) keeps the plain "mine" scope on the normal queue,
    // but on Cold Orders it is narrowed to the in-house accounts' orders that
    // are assigned to them, never anyone else's.
    if (!base.canViewAll && !cold) return base;
    const ids = await this.inHouse.ids();
    if (ids.includes(me.id)) return base;
    if (!base.canViewAll) return { ...base, cold: { mode: 'only', ids } };
    return { ...base, cold: { mode: cold ? 'only' : 'exclude', ids } };
  }

  /**
   * What this caller may do to this order — permissions × state machine.
   *
   * ONE cached permission read (`getEffectivePermissions`) answers eleven
   * questions. Calling `hasAll` eleven times would be eleven cache round trips
   * per page view for a set that is already loaded as a unit.
   *
   * The state machine is folded in HERE and not in the browser: `editItems` is
   * "has the grant AND the order is still open", and a client that ANDs those
   * two itself has re-implemented `itemsEditable` — the second copy that drifts.
   */
  private capabilities(
    perms: Set<string>,
    d: {
      itemsEditable: boolean;
      basketOpen: boolean;
      finalPriceOpen: boolean;
      canBackToPending: boolean;
      nextStatuses: readonly string[];
      nextDispatchStages: readonly string[];
      /**
       * The caller IS this order's merchant. It unlocks the OPERATION section
       * unconditionally — those fees (delivery / RTO for drop-shipping, the
       * accrued profile fees for a service order) are money billed to HIM, and
       * a merchant has to be able to account for every dollar he pays. It does
       * NOT unlock the Merchant or Platform sections — margin split and our cut
       * stay behind their own grants.
       */
      isOrderMerchant: boolean;
    },
  ): OrderCapabilitiesModel {
    const has = (k: string) => perms.has(k);
    return {
      editItems: has('orders.items.edit') && d.basketOpen,
      editClient: has('orders.client.edit') && d.itemsEditable,
      editPrimaryTotal: has('orders.primaryTotal.edit') && d.basketOpen,
      editSellPrice: has('orders.sellPrice.edit') && d.basketOpen,
      // NOT gated on itemsEditable: what the customer pays is still negotiable
      // after confirmation, until DIP, a close, or a QS parcel
      // (`finalPriceLock`, which the service enforces too).
      editFinalTotal: has('orders.finalTotal.edit') && d.finalPriceOpen,
      // A supervisor edits directly; the request path is for everyone else.
      requestFinalTotal:
        has('orders.finalTotal.request') &&
        !has('orders.finalTotal.edit') &&
        d.finalPriceOpen,
      advanceStatus: has('orders.status.advance') && d.nextStatuses.length > 0,
      cancelOrder:
        has('orders.status.cancel') && d.nextStatuses.includes('cancelled'),
      backToPending: has('orders.status.back') && d.canBackToPending,
      resetOrder: has('orders.reset'),
      logContact: has('orders.status.advance'),
      advanceDispatch:
        has('orders.dispatch.advance') && d.nextDispatchStages.length > 0,

      viewFees: has('orders.finance.viewFees') || d.isOrderMerchant,
      viewMarketerFinance: has('orders.finance.viewMarketer'),
      viewCompanyFinance: has('orders.finance.viewCompany'),

      // Same grant `scopeFor` keys the whole-queue view off. A merchant only
      // ever reaches their own orders, so "which merchant" is only ever a
      // question a staff viewer asks.
      viewMerchant: has('orders.viewAll') || has('orders.viewAgency'),
    };
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  @Query(() => OrderPageModel, {
    // Named explicitly: the METHOD cannot be called `orders` (that is the
    // injected service on `this`), but the published field must be, because
    // `orders_` is not a name any client should have to type.
    name: 'orders',
    description:
      'The order queue. Cursor-paginated; never returns an unbounded list.',
  })
  @Permissions('orders.view')
  async listOrders(
    @Args() args: OrderListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderPageModel> {
    const canSeeFail = await this.authz.hasAll(me.id, [FAILED_SHIPPING]);
    if (args.failedShipping && !canSeeFail) {
      throw AppException.forbidden('You cannot view failed shipping orders.');
    }
    // Failed Shipping lists EVERY failed order: no in-house ("cold") partition.
    let viewer: Viewer;
    if (args.failedShipping) {
      viewer = await this.viewer(me);
      if (args.traderId && !(await this.authz.hasAll(me.id, ['traders.view']))) {
        throw AppException.forbidden('You cannot filter by trader.');
      }
      await this.applyAgencyFilter(viewer, args);
    } else {
      viewer = await this.queueViewerFor(me, args);
    }
    const page = await this.orders.list(viewer, args);
    const fails = canSeeFail
      ? await this.orders.shipFailuresFor(
          page.rows.filter((r) => r.status === 'wfd').map((r) => BigInt(r.id as string)),
        )
      : null;

    // Merchant identity is decorated HERE, not inside the cached list payload:
    // the `#<id> <username>` shape depends on `users.viewPii`, and folding a
    // per-viewer string into the shared 30s list cache would serve one caller's
    // PII view to another. `merchantRefForMany` resolves it per request —
    // zero queries for a caller without the grant, and each username rides its
    // own 24h key for one that has it. Same pattern as the export fetcher.
    const canViewPii = await this.authz.hasAll(me.id, ['users.viewPii']);
    const labels = await this.labels.merchantRefForMany(
      page.rows.map((r) => BigInt(r.merchantId as string)),
      canViewPii,
    );

    const qs = await this.orders.qsInfoFor(
      page.rows.map((r) => BigInt(r.id as string)),
    );

    return this.mapper.toPage({
      ...page,
      rows: page.rows.map((r) => ({
        ...r,
        merchantLabel: labels.get(String(r.merchantId)) ?? null,
        hasAwb: !!qs.get(String(r.id))?.awb,
        shipFailMessage: fails?.get(String(r.id))?.m ?? null,
        shipFailAt: fails?.get(String(r.id))?.at ?? null,
        shipFailSource: fails?.get(String(r.id))?.s ?? null,
        // Only while the order is in DIP — anywhere else the sub-status is noise.
        qsSubstatus:
          r.status === 'dip' ? (qs.get(String(r.id))?.sub ?? null) : null,
      })),
    });
  }

  @Query(() => Int, {
    description: 'How many WFD orders are currently stuck in Failed Shipping.',
  })
  @Permissions(FAILED_SHIPPING)
  async failedShippingCount(@CurrentUser() me: AuthContextUser): Promise<number> {
    return this.orders.failedShippingCount(await this.viewer(me));
  }

  @Query(() => [OrderStatusCountModel], {
    description:
      'Per-status counts for the tab bar. Cached apart from the list at 5m — they are the expensive half and tolerate lag.',
  })
  @Permissions('orders.view')
  async orderStatusCounts(
    @Args() args: OrderListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderStatusCountModel[]> {
    return (await this.orders.counts(
      await this.queueViewerFor(me, args),
      args,
    )) as OrderStatusCountModel[];
  }

  @Query(() => OrderMoneySummaryModel, {
    description:
      'Revenue / Earnings / Returns cards above the queue. Same filters as orderStatusCounts, cached with them.',
  })
  @Permissions('orders.view')
  async orderMoneySummary(
    @Args() args: OrderListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderMoneySummaryModel> {
    return this.orders.moneySummary(await this.queueViewerFor(me, args), args);
  }

  /**
   * The dashboard navbar's omni-search box.
   *
   * Authenticated-only (class `GqlAuthGuard`), NOT `@Permissions`-gated: the
   * box has two independent sections and a caller may legitimately hold only
   * one of `orders.view` / `products.view`. Each section is blanked here when
   * the caller lacks its grant, so the cache entry inside the service stays
   * keyed on (scope, term) — never on the permission set.
   */
  @Query(() => QuickSearchModel, {
    name: 'quickSearch',
    description:
      'Navbar omni-search: ≤6 orders + ≤6 products for a 2+ char term. Orders are scoped by `orders.viewAll` exactly like the queue. Cached 5m per (scope, term).',
  })
  async quickSearch(
    @Args('q', { type: () => String }) q: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<QuickSearchModel> {
    const perms = await this.authz.getEffectivePermissions(me.id);
    const canOrders = perms.has('orders.view');
    const canProducts = perms.has('products.view');
    if (!canOrders && !canProducts) return { orders: [], products: [] };

    const hits = await this.orders.quickSearch(await this.viewer(me), q);
    return {
      orders: canOrders ? hits.orders : [],
      products: canProducts ? hits.products : [],
    };
  }

  @Query(() => OrderDetailModel)
  @Permissions('orders.view')
  async order(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderDetailModel> {
    const [detail, perms] = await Promise.all([
      this.orders.detail(await this.viewer(me), BigInt(id)),
      this.authz.getEffectivePermissions(me.id),
    ]);
    const qs = (await this.orders.qsInfoFor([detail.order.id as bigint])).get(
      String(detail.order.id),
    );
    const can = this.capabilities(perms, {
      ...detail,
      basketOpen: basketLock(detail.machine, detail.status, !!qs?.awb) === null,
      finalPriceOpen:
        finalPriceLock(detail.machine, detail.status, !!qs?.awb) === null,
      isOrderMerchant: (detail.order.merchantId as bigint) === me.id,
    });
    // The merchant identity is ALWAYS shown — two states only, app-wide: `#<id>`
    // for everyone, `#<id> <username>` for a `users.viewPii` holder. Read
    // straight off the permission set already loaded above, no extra call.
    // (`can.viewMerchant` / `orders.viewAll` no longer gates this; the id is an
    // opaque handle every `orders.view` holder already receives.)
    const merchantLabel = await this.labels.merchantRefFor(
      detail.order.merchantId as bigint,
      perms.has('users.viewPii'),
    );
    const shipFail =
      detail.status === 'wfd' && perms.has(FAILED_SHIPPING)
        ? (await this.orders.shipFailuresFor([detail.order.id as bigint])).get(
            String(detail.order.id),
          )
        : null;
    const out = this.mapper.toDetail({
      ...detail,
      shipFail,
      can,
      merchantLabel,
      qsAwb: qs?.awb ?? null,
      qsSubstatus: detail.status === 'dip' ? (qs?.sub ?? null) : null,
    });
    // Fee-profile orders: the projected "if delivered" fees and the profile's
    // CURRENT Payment flag — the same numbers the queue badge shows.
    const est = await this.orders.estimatedFeesFor(detail.order, detail.status);
    out.estimatedFees = est.lines;
    out.paymentOn = est.paymentOn;
    // Who made each call is for staff only (holders of the work-orders grant) — a merchant never
    // receives it (same rule as `orderStatusFlow`).
    if (!(perms.has('orders.status.advance') || perms.has('orders.viewAll'))) {
      for (const c of out.contacts) {
        c.agentId = null;
        c.agentLabel = null;
      }
    }
    return out;
  }

  @Query(() => OrderNeighborsModel, {
    description:
      "Prev/Next targets for the order-view pager: the caller's pending/processing queue, ordered by id, no wrap. null at the ends.",
  })
  @Permissions('orders.view')
  async orderNeighbors(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
    @Args('cold', { type: () => Boolean, nullable: true }) cold?: boolean,
    @Args('skipHidden', { type: () => Boolean, nullable: true })
    skipHidden?: boolean,
  ): Promise<OrderNeighborsModel> {
    return this.orders.neighbors(
      await this.queueViewer(me, cold),
      BigInt(id),
      !!skipHidden,
    );
  }

  @Query(() => [OrderActivityModel], {
    description:
      'This order’s timeline: status changes, resets, calls and line edits, newest first.',
  })
  @Permissions('orders.view')
  async orderActivity(
    @Args('orderId', { type: () => ID }) orderId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderActivityModel[]> {
    // Scope first: the feed quotes client names and agent notes, so it must not
    // be readable for an order the caller cannot open.
    await this.orders.detail(await this.viewer(me), BigInt(orderId));
    const rows = await this.orders.activity(BigInt(orderId));
    return rows.map((r) => ({
      id: r.id,
      occurredAt: new Date(r.occurredAt),
      actorId: r.actorId,
      actorLabel: r.actorLabel,
      action: r.action,
      summary: r.summary,
      changes: this.mapper.toActivityChanges(r.diffJson),
    }));
  }

  @Query(() => [OrderStatusFlowEntryModel], {
    description:
      'The marketer-facing status flow of one order, oldest first: creation, then every status / dispatch-stage movement and reset. The mover is named only to viewers who are not the order’s own merchant.',
  })
  @Permissions('orders.view')
  async orderStatusFlow(
    @Args('orderId', { type: () => ID }) orderId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderStatusFlowEntryModel[]> {
    // Scope first — same door as `orderActivity`. NOT cached, same reason: a
    // click-through on one order, one bounded index range, and the whole point
    // is to show what just happened.
    const detail = await this.orders.detail(await this.viewer(me), BigInt(orderId));
    const order = detail.order as { merchantId: bigint; createdAt: string | Date };
    const perms = await this.authz.getEffectivePermissions(me.id);
    const showActor =
      perms.has('orders.status.advance') || perms.has('orders.viewAll');
    const logistic = detail.type === 'logistic';
    const rows = await this.orders.statusFlowRows(BigInt(orderId));

    const out: OrderStatusFlowEntryModel[] = [
      {
        at: new Date(order.createdAt),
        kind: 'created',
        status: null,
        fromStatus: null,
        dispatchStage: null,
        actorLabel: null,
        cancelReason: null,
      },
    ];
    // Only what has a source: creation + logged movements. No birth-time
    // wfd / label_created is invented — a pending order never was there.
    for (const r of rows) {
      const at = r.occurredAt;
      const actor = showActor ? r.actorLabel : null;
      const ch = this.mapper.toActivityChanges(r.diffJson);
      const get = (f: string) => ch.find((c) => c.field === f);
      if (r.action === 'order.contacted') {
        // Legacy: a call's auto-advance used to log only this row, never a
        // status_changed. Newer calls have both — skip when one is within 5s.
        const to = /\(order moved to (\w+)\)/.exec(r.summary ?? '')?.[1];
        if (!to) continue;
        const dup = rows.some(
          (o) =>
            o.action === 'order.status_changed' &&
            Math.abs(o.occurredAt.getTime() - at.getTime()) < 5000 &&
            this.mapper.toActivityChanges(o.diffJson).find((c) => c.field === 'status')?.after === to,
        );
        if (!dup) out.push(this.flowEntry(at, 'status', to, null, null, actor));
      } else if (r.action === 'order.dispatch_changed') {
        const to = get('dispatchStage')?.after;
        if (to) out.push(this.flowEntry(at, 'dispatch', null, null, to, actor));
      } else {
        const st = get('status');
        if (!st?.after) continue;
        const isReset = r.action === 'order.reset';
        // 094: a refund moves delivered → returned; the history reads "Refunded".
        const shown = r.action === 'order.refunded' ? 'refunded' : st.after;
        const entry = this.flowEntry(at, isReset ? 'reset' : 'status', shown, isReset ? st.before : null, null, actor);
        if (!isReset && shown === 'cancelled') {
          entry.cancelReason = get('cancelReason')?.after ?? null;
        }
        out.push(entry);
        if (isReset && logistic && st.after === 'wfd') {
          out.push(this.flowEntry(at, 'dispatch', null, null, 'label_created'));
        }
      }
    }
    // Entries logged before the reason was recorded: the order's CURRENT reason
    // is the truth for its latest cancellation (a reset clears it).
    const current = (detail.order as { cancelReason?: { content: string } | string | null }).cancelReason;
    const currentText = typeof current === 'string' ? current : (current?.content ?? null);
    if (currentText && detail.status === 'cancelled') {
      for (let i = out.length - 1; i >= 0; i--) {
        if (out[i].kind === 'status' && out[i].status === 'cancelled') {
          out[i].cancelReason ??= currentText;
          break;
        }
      }
    }
    return out;
  }

  private flowEntry(
    at: Date,
    kind: string,
    status: string | null,
    fromStatus: string | null,
    dispatchStage: string | null,
    actorLabel: string | null = null,
  ): OrderStatusFlowEntryModel {
    return { at, kind, status, fromStatus, dispatchStage, actorLabel, cancelReason: null };
  }

  @Query(() => OrderDeletePreviewModel, {
    description:
      'What is attached to these orders, and may they be archived at all — drives the Delete confirmation.',
  })
  @Permissions('orders.delete')
  async orderDeletePreview(
    @Args('orderIds', { type: () => [ID] }) orderIds: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderDeletePreviewModel> {
    // Cap the selection the same way bulk archive does (200) so a hand-crafted
    // request cannot turn the count fan-out into a large IN (...).
    const ids = [...new Set(orderIds)].slice(0, 200).map((id) => BigInt(id));
    return this.orders.deletePreview(await this.viewer(me), ids);
  }

  @Query(() => [CancelReasonModel], {
    description: 'The cancellation picklist. Reference tier — cached 30 days.',
  })
  @Permissions('orders.view')
  async orderCancelReasons(): Promise<CancelReasonModel[]> {
    return this.orders.cancelReasons();
  }

  @Query(() => [ProductOptionModel], {
    description:
      'Cross-sells reachable from the primary products already on this order. One-directional by design.',
  })
  @Permissions('orders.items.edit')
  async orderCrossSellOptions(
    @Args('orderId', { type: () => ID }) orderId: string,
  ): Promise<ProductOptionModel[]> {
    return this.mapper.toProductOptions(
      await this.items.crossSellOptions(BigInt(orderId)),
    );
  }

  @Query(() => [ProductOptionModel], {
    description: 'The global free-gift pool.',
  })
  @Permissions('orders.items.edit')
  async orderFreeGiftOptions(): Promise<ProductOptionModel[]> {
    return this.mapper.toProductOptions(await this.items.freeGiftOptions());
  }

  @Query(() => OrderPickerResultModel, {
    description:
      'The product picker behind Add Primary / Free-Gift / Up-sell / Cross-sell. Scoped to THIS order’s country and stock pool; every row it returns is one addOrderItem will accept.',
  })
  @Permissions('orders.items.edit')
  async orderProductPicker(
    @Args() args: OrderPickerArgs,
  ): Promise<OrderPickerResultModel> {
    return this.mapper.toPicker(
      await this.picker.search({
        orderId: BigInt(args.orderId),
        kind: args.kind,
        sourceSkuId: args.sourceSkuId ? BigInt(args.sourceSkuId) : null,
        search: args.search ?? null,
        categoryId: args.categoryId ?? null,
        limit: args.limit ?? undefined,
      }),
    );
  }

  @Query(() => [Int], {
    description:
      'Ids of countries with at least one live order in the caller’s scope — feeds the sidebar’s All Orders sub-toggler. Cached 30d, invalidated by order-creating writes.',
  })
  @Permissions('orders.view')
  async orderCountries(@CurrentUser() me: AuthContextUser): Promise<number[]> {
    return this.orders.countriesWithOrders(await this.viewer(me));
  }

  @Query(() => [OrderAgentOptionModel], {
    description:
      'Staff who may be set as an order’s operator — the Assign picker. Operations roles only; cached 24h.',
  })
  @Permissions('orders.viewAll')
  async orderAgents(): Promise<OrderAgentOptionModel[]> {
    return this.orders.agentOptions();
  }

  // ── Queue filter option lists (server-searched typeaheads) ──────────────────

  @Query(() => [OrderMarketerOptionModel], {
    description:
      'Marketer / merchant accounts for the queue’s Marketer filter. Server-searched (debounced typeahead); cached 5m.',
  })
  // 127 — staff (`viewAll`) see every merchant; an active agency only its own.
  // The key is resolved INSIDE, so this one query feeds every merchant picker.
  @Permissions('orders.view')
  async orderMarketers(
    @Args() args: OrderFilterOptionArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderMarketerOptionModel[]> {
    const sc = await this.scope.resolve(me.id, {
      all: 'orders.viewAll',
      agency: 'orders.viewAgency',
    });
    if (sc.kind === 'self') throw AppException.forbidden();
    return this.orders.marketerOptions(
      args.search ?? null,
      args.limit ?? null,
      await this.authz.hasAll(me.id, ['users.viewPii']),
      sc.kind === 'agency' ? { id: sc.agencyId, token: cacheToken(sc) } : null,
    );
  }

  @Query(() => [OrderProductFilterOptionModel], {
    description:
      'Products for the queue’s Product filter. Matches title in either language. Server-searched; cached 5m.',
  })
  @Permissions('orders.view')
  async orderFilterProducts(
    @Args() args: OrderFilterOptionArgs,
  ): Promise<OrderProductFilterOptionModel[]> {
    return this.orders.productOptions(args.search ?? null, args.limit ?? null);
  }

  @Query(() => [OrderSkuFilterOptionModel], {
    description:
      'SKUs for the queue’s SKU filter. Matches the SKU code or the parent product’s title. Server-searched; cached 5m.',
  })
  @Permissions('orders.view')
  async orderFilterSkus(
    @Args() args: OrderFilterOptionArgs,
  ): Promise<OrderSkuFilterOptionModel[]> {
    return this.orders.skuOptions(args.search ?? null, args.limit ?? null);
  }

  // ── Assignment ─────────────────────────────────────────────────────────────

  /**
   * Set or clear the operator (`agent_id`) on a batch of orders. Returns the
   * number of rows actually changed.
   *
   * `orders.viewAll` rather than `.status.advance`: handing work to an agent is
   * a supervisory act, and it is the same grant that lets the caller see the
   * whole queue they are dividing up.
   */
  @Mutation(() => Int, {
    description:
      'Assign (or clear, with a null agentId) the operator on one or more orders. From Confirmed on, an operator already set is locked and that order is skipped. Returns rows changed.',
  })
  @Permissions('orders.viewAll')
  async assignOrders(
    @Args('input') input: AssignOrdersInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.mutations.assign(
      me.id,
      input.orderIds.map((id) => BigInt(id)),
      input.agentId ? BigInt(input.agentId) : null,
    );
  }

  @Mutation(() => Int, {
    description:
      'Hide up to 200 orders from the Merchants Orders pages. Changes nothing else about them. Returns rows changed.',
  })
  @Permissions('orders.viewAll')
  async bulkHideOrders(
    @Args('input') input: BulkOrderIdsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.mutations.hide(
      input.orderIds.map((id) => BigInt(id)),
      me.id,
    );
  }

  // ── Status ─────────────────────────────────────────────────────────────────

  /**
   * One mutation for every forward edge, with the legality check server-side.
   *
   * Cancelling requires a SECOND permission on top of `advance`, checked here
   * because the guard decorator takes one key and this endpoint carries two
   * risk levels depending on its argument.
   */
  @Mutation(() => OrderTransitionResultModel, {
    description:
      'Advance one legal edge. Refusals are errors; `stockWarnings` carries the ' +
      'low-stock SKUs a successful dispatch left behind.',
  })
  @Permissions('orders.status.advance')
  async transitionOrder(
    @Args('input') input: TransitionOrderInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderTransitionResultModel> {
    if (input.to === 'cancelled') {
      // Checked here rather than by the decorator: this endpoint carries two
      // different risk levels depending on its argument, and @Permissions takes
      // one key.
      if (!(await this.authz.hasAll(me.id, ['orders.status.cancel']))) {
        throw AppException.forbidden(
          'You do not have permission to cancel orders',
        );
      }
    }
    const stockWarnings = await this.mutations.transition(
      BigInt(input.orderId),
      input.to,
      me.id,
      input.cancelReasonId ?? null,
      input.delayedTo ?? null,
    );
    return { ok: true, stockWarnings };
  }

  /**
   * Move a selection of orders to one chosen status.
   *
   * Same two risk levels as `transitionOrder`: `orders.status.advance` is the
   * decorator gate, and a `to` of `cancelled` additionally needs
   * `orders.status.cancel` — checked here because @Permissions takes one key and
   * this endpoint carries both. Each order then runs the identical per-order
   * transition; the result is a per-order breakdown, never all-or-nothing.
   */
  @Mutation(() => BulkTransitionResultModel, {
    description:
      'Move up to 200 orders to one status. Per-order: `moved`, `skipped` ' +
      '(not a legal edge from where it is), or `failed` (legal but refused). ' +
      'No order rolls back another.',
  })
  @Permissions('orders.status.advance')
  async bulkTransitionOrders(
    @Args('input') input: BulkTransitionOrdersInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkTransitionResultModel> {
    if (input.to === 'cancelled') {
      if (!(await this.authz.hasAll(me.id, ['orders.status.cancel']))) {
        throw AppException.forbidden(
          'You do not have permission to cancel orders',
        );
      }
    }
    const res = await this.mutations.bulkTransition(
      input.orderIds.map((id) => BigInt(id)),
      input.to,
      me.id,
      input.cancelReasonId ?? null,
      input.delayedTo ?? null,
    );
    return {
      ...res,
      outcomes: res.outcomes.map((o) => ({
        ...o,
        kind: o.kind as BulkTransitionResultKindGql,
      })),
    };
  }

  @Mutation(() => Boolean, {
    description:
      'Call-center correction. Refused once the order has entered logistics — use resetOrder, which unwinds stock and money properly.',
  })
  @Permissions('orders.status.back')
  async backToPending(
    @Args('orderId', { type: () => ID }) orderId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.mutations.backToPending(BigInt(orderId), me.id);
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Move a logistic order’s dispatch sub-stage forward (label_created → preparing → ready) while it sits in wfd. Presentation/warehouse tracking only — no stock, no money, not the status machine. Recorded on activity.v1 like every status change.',
  })
  @Permissions('orders.dispatch.advance')
  async advanceOrderDispatch(
    @Args('input') input: AdvanceOrderDispatchInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.mutations.advanceDispatchStage(
      BigInt(input.orderId),
      input.to,
      me.id,
    );
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Unwind the order completely: stock returned, money reversed, epoch bumped, status back to the type’s starting point. Available from any status.',
  })
  @Permissions('orders.reset')
  async resetOrder(
    @Args('orderId', { type: () => ID }) orderId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.mutations.reset(BigInt(orderId), me.id);
    return true;
  }

  @Mutation(() => BulkTransitionResultModel, {
    description:
      '"Set as paid" — BULK ONLY. Confirms the COD cash for delivered, Payment-on orders arrived and releases profit − fees to the wallet. Per-order: `moved` (settled), `skipped` (not delivered / Payment off / already paid), `failed`.',
  })
  @Permissions('orders.markPaid')
  async bulkSetOrdersPaid(
    @Args('input') input: BulkOrderIdsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkTransitionResultModel> {
    const res = await this.mutations.bulkMarkPaid(
      input.orderIds.map((id) => BigInt(id)),
      me.id,
    );
    return {
      ...res,
      outcomes: res.outcomes.map((o) => ({
        ...o,
        kind: o.kind as BulkTransitionResultKindGql,
      })),
    };
  }

  @Mutation(() => BulkTransitionResultModel, {
    description:
      '"Refund" — BULK ONLY. For delivered, PAID orders: posts a negative `refund` wallet transaction mirroring the payout (the payout itself is untouched), moves the order to `returned` and puts its stock back — one transaction per order, all or nothing. Per-order: `moved` (refunded), `skipped` (not delivered / not paid / already refunded), `failed`.',
  })
  @Permissions('orders.refund')
  async bulkRefundOrders(
    @Args('input') input: BulkOrderIdsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkTransitionResultModel> {
    const res = await this.mutations.bulkRefund(
      input.orderIds.map((id) => BigInt(id)),
      me.id,
    );
    return {
      ...res,
      outcomes: res.outcomes.map((o) => ({
        ...o,
        kind: o.kind as BulkTransitionResultKindGql,
      })),
    };
  }

  @Mutation(() => BulkTransitionResultModel, {
    description:
      'Reset up to 200 orders: each one has stock returned, money reversed (including `payment` back to unpaid), epoch bumped and status sent back to its start. Per-order result; no order rolls back another.',
  })
  @Permissions('orders.reset')
  async bulkResetOrders(
    @Args('input') input: BulkOrderIdsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkTransitionResultModel> {
    const res = await this.mutations.bulkReset(
      input.orderIds.map((id) => BigInt(id)),
      me.id,
    );
    return {
      ...res,
      outcomes: res.outcomes.map((o) => ({
        ...o,
        kind: o.kind as BulkTransitionResultKindGql,
      })),
    };
  }

  // ── Calls ──────────────────────────────────────────────────────────────────

  @Mutation(() => Boolean, {
    description:
      'Log a contact attempt. May move the order by itself: answered → processing, no-answer → no_answer, and the 9th consecutive miss cancels with reason 56.',
  })
  @Permissions('orders.status.advance')
  async logOrderContact(
    @Args('input') input: LogContactInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.mutations.logContact(
      {
        orderId: BigInt(input.orderId),
        channel: input.channel,
        result: input.result,
        note: input.note ?? null,
        occurredAt: input.occurredAt ?? null,
      },
      me.id,
    );
    return true;
  }

  // ── Items ──────────────────────────────────────────────────────────────────

  @Mutation(() => Boolean)
  @Permissions('orders.items.edit')
  async addOrderItem(
    @Args('input') input: AddOrderItemInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.items.addItem(
      {
        orderId: BigInt(input.orderId),
        skuId: BigInt(input.skuId),
        kind: input.kind,
        qty: input.qty,
        unitPrice: input.unitPrice ?? null,
        canEditPrice: (await this.authz.getEffectivePermissions(me.id)).has(
          'orders.sellPrice.edit',
        ),
      },
      me.id,
    );
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('orders.items.edit')
  async updateOrderItem(
    @Args('input') input: UpdateOrderItemInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.items.updateItem(
      BigInt(input.itemId),
      {
        qty: input.qty ?? null,
        unitPrice: input.unitPrice ?? null,
        canEditPrice: (await this.authz.getEffectivePermissions(me.id)).has(
          'orders.sellPrice.edit',
        ),
      },
      me.id,
    );
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('orders.items.edit')
  async removeOrderItem(
    @Args('itemId', { type: () => ID }) itemId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.items.removeItem(BigInt(itemId), me.id);
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'The marketer’s declared total for the whole order. Its own permission: it moves his profit without touching a line.',
  })
  @Permissions('orders.primaryTotal.edit')
  async setOrderPrimaryTotal(
    @Args('input') input: SetPrimaryTotalInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.items.setPrimaryTotal(BigInt(input.orderId), input.total, me.id);
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'What the customer pays at the door. NULL clears the override. Its OWN permission, and it takes no part in settlement — the marketer’s payout is computed from the lines.',
  })
  @Permissions('orders.finalTotal.edit')
  async setOrderFinalTotal(
    @Args('input') input: SetFinalTotalInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.items.setFinalTotal(
      BigInt(input.orderId),
      input.total ?? null,
      me.id,
    );
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      '"Send to Review": file a final-price change for a supervisor. Replaces this order’s previous pending/rejected request.',
  })
  @Permissions('orders.finalTotal.request')
  async requestOrderFinalTotal(
    @Args('input') input: RequestFinalTotalInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    const id = BigInt(input.orderId);
    await this.orders.assertVisible(await this.viewer(me), id);
    await this.finalRequests.request(id, input.total, me.id);
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Approve (applies the price through the same path as a direct edit) or reject a pending final-price request.',
  })
  @Permissions('orders.finalTotal.edit')
  async decideOrderFinalTotalRequest(
    @Args('input') input: DecideFinalTotalRequestInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    const req = await this.finalRequests.byId(BigInt(input.requestId));
    if (!req) throw AppException.notFound('Request not found');
    await this.orders.assertVisible(await this.viewer(me), BigInt(req.orderId));
    await this.finalRequests.decide(
      BigInt(input.requestId),
      input.approve,
      input.reason ?? null,
      me.id,
    );
    return true;
  }

  @Query(() => FinalPriceRequestModel, { nullable: true })
  @Permissions('orders.view')
  async orderFinalPriceRequest(
    @Args('orderId', { type: () => ID, nullable: true }) orderId: string | null,
    @Args('requestId', { type: () => ID, nullable: true })
    requestId: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<FinalPriceRequestModel | null> {
    const req = requestId
      ? await this.finalRequests.byId(BigInt(requestId))
      : orderId
        ? await this.finalRequests.latestForOrder(BigInt(orderId))
        : null;
    if (!req) return null;
    await this.orders.assertVisible(await this.viewer(me), BigInt(req.orderId));
    return req;
  }

  // ── Client ─────────────────────────────────────────────────────────────────

  @Mutation(() => Boolean, {
    description:
      'Save the client information. Writes the ORDER’s frozen copy and the CUSTOMER’s latest-known row in one transaction. The phone is normalised server-side.',
  })
  @Permissions('orders.client.edit')
  async updateOrderClient(
    @Args('input') input: UpdateOrderClientInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.client.update(
      {
        orderId: BigInt(input.orderId),
        name: input.name,
        phoneCode: input.phoneCode,
        phone: input.phone,
        phoneAlt: input.phoneAlt ?? null,
        email: input.email ?? null,
        cityId: input.cityId ? BigInt(input.cityId) : null,
        areaId: input.areaId ? BigInt(input.areaId) : null,
        nationalAddress: input.nationalAddress ?? null,
        address: input.address ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        note: input.note ?? null,
        extra: input.extra ?? null,
      },
      me.id,
    );
    return true;
  }

  // ── Export ─────────────────────────────────────────────────────────────────
  //
  // The queue, as the caller currently sees it, to xlsx. Runs on the shared
  // `AdminExportService` job engine (register → poll → download-once), but with
  // ITS OWN column set, ITS OWN fetcher, and ITS OWN grant: `orders.export`,
  // which merchants hold — `exports.create` guards the admin lists and they do
  // not have it. The fetcher goes through `OrdersService.exportPage`, which
  // reuses `whereFor`/`scopeFor` verbatim, so nothing lands in the sheet that
  // was not visible on the screen.

  /** Sheet columns. Server-side, so no caller can widen the projection. */
  private static readonly EXPORT_COLUMNS: ExportColumn[] = [
    // The courier-sheet block FIRST, in the exact order and spelling the
    // owner's template uses. Each header is only a rename: the value still comes
    // from the same row field it always did. The sheet follows THIS order
    // whatever order the picker sent (the request is intersected, never sorted).
    { key: 'product', label: 'Product Description', width: 34 },
    { key: 'sku', label: 'SKU', width: 20 },
    { key: 'id', label: 'Reference', type: 'int', width: 12 },
    { key: 'reference', label: 'Ext. Reference', width: 18 },
    // The QS shipment's AWB (blank until the order has one).
    { key: 'awb', label: 'AWB', width: 18 },
    { key: 'clientName', label: 'Name', width: 24 },
    { key: 'mobile', label: 'Mobile', width: 18 },
    { key: 'clientCity', label: 'City', width: 18 },
    { key: 'area', label: 'Area', width: 18 },
    { key: 'clientAddress', label: 'Address', width: 40 },
    { key: 'country', label: 'Country', width: 18 },
    { key: 'paymentType', label: 'Payment Type', width: 14 },
    { key: 'payableTotal', label: 'COD Amount', type: 'plain', width: 14 },
    { key: 'pieces', label: 'Pieces', type: 'int', width: 8 },
    { key: 'unitPrice', label: 'Price', type: 'plain', width: 14 },
    { key: 'weight', label: 'Weight', width: 10 },
    { key: 'status', label: 'status', width: 14 },
    { key: 'createdAt', label: 'created_at', type: 'date', width: 20 },
    { key: 'updatedAt', label: 'updated_at', type: 'date', width: 20 },
    // Everything else, original names.
    { key: 'type', label: 'Type', width: 16 },
    // Which kind of line this row is: primary / up_sell / cross_sell / free_gift.
    { key: 'lineKind', label: 'Line type', width: 12 },
    // Hidden at the owner's request; the line mapping in `exportPage` is kept too.
    // { key: 'productThumb', label: 'Thumbnail', type: 'image' },
    // Needs `traders.view`; dropped from the sheet without it.
    { key: 'trader', label: 'Trader', width: 22 },
    { key: 'productId', label: 'Product ID', type: 'int', width: 11 },
    { key: 'primaryTotal', label: 'Primary total', type: 'plain', width: 14 },
    { key: 'liftTotal', label: 'Lift total', type: 'plain', width: 12 },
    { key: 'deliveryFee', label: 'Delivery fee', type: 'plain', width: 12 },
    { key: 'rtoFee', label: 'RTO fee', type: 'plain', width: 12 },
    { key: 'currencyCode', label: 'Currency', width: 10 },
    { key: 'merchant', label: 'Merchant', width: 24 },
    { key: 'agent', label: 'Operator', width: 24 },
    { key: 'assignedAt', label: 'Assigned', type: 'date', width: 20 },
    { key: 'callAttempts', label: 'Calls', type: 'int', width: 8 },
    { key: 'cancelReason', label: 'Cancel reason', width: 28 },
    { key: 'confirmedAt', label: 'Confirmed', type: 'date', width: 20 },
    { key: 'deliveredAt', label: 'Delivered', type: 'date', width: 20 },
    { key: 'cancelledAt', label: 'Cancelled', type: 'date', width: 20 },
  ];

  @Mutation(() => ExportJobModel, {
    description:
      'Start an xlsx export of the order queue under the current filters/view. Returns a job id to poll with `ordersExportJob`.',
  })
  @Permissions('orders.export')
  async ordersStartExport(
    @Args() args: OrderExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    // Narrowing only: the requested keys are INTERSECTED with the server's own
    // set, so a caller can drop columns but never add one it was not given.
    const wanted = new Set(args.columns ?? []);
    const picked = OrdersResolver.EXPORT_COLUMNS.filter((c) =>
      wanted.has(c.key),
    );
    // Who supplies a product is staff information.
    const canSeeTraders = await this.authz.hasAll(me.id, ['traders.view']);
    const sheetColumns = (
      picked.length ? picked : OrdersResolver.EXPORT_COLUMNS
    ).filter((c) => canSeeTraders || c.key !== 'trader');
    const viewer = await this.queueViewerFor(me, args);
    // The exported merchant column follows the same gate as the on-screen chip:
    // `#<id>` for everyone, `<username>` only for a `users.viewPii` holder. The
    // operator column is an ACTOR reference and keeps its plain-name resolution.
    const canViewPii = await this.authz.hasAll(me.id, ['users.viewPii']);

    const fetcher: ExportFetcher = async (page, perPage) => {
      const { rows, total, consumed } = await this.orders.exportPage(
        viewer,
        args,
        page,
        perPage,
      );
      // Merchant + operator are soft references to `users` — resolved the same
      // 24h-cached way the activity timeline resolves an actor, once per
      // distinct id per chunk.
      const [merchantLabels, agentLabels] = await Promise.all([
        this.labels.merchantRefForMany(
          rows.map((r) => BigInt(r.merchantId)),
          canViewPii,
        ),
        this.labels.labelForMany(
          rows.map((r) => (r.agentId ? BigInt(r.agentId) : null)),
        ),
      ]);
      return {
        total,
        consumed,
        rows: rows.map((r) => ({
          ...r,
          merchant: merchantLabels.get(r.merchantId) ?? `#${r.merchantId}`,
          agent: r.agentId
            ? (agentLabels.get(r.agentId) ?? `#${r.agentId}`)
            : '',
        })),
      };
    };

    return this.exports.start(
      { kind: 'orders', columns: sheetColumns, args, ownerId: me.id },
      fetcher,
    );
  }

  @Query(() => ExportJobModel, {
    description: 'Poll an order export job started with `ordersStartExport`.',
  })
  @Permissions('orders.export')
  ordersExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.get(id, me.id);
  }
}
