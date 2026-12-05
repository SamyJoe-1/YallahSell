import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { IntegrationBlockService } from './integration-block.service';
import { BadRequestException, UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { IntegrationsService } from './integrations.service';
import { IntegrationVerifyService } from './integration-verify.service';
import { GoogleOAuthService } from './google-oauth.service';
import { GoogleSheetPollerService } from './google-sheet-poller.service';
import { IntakeQueueService } from './intake-queue.service';
import { IntakeQueueConsumer } from './intake-queue.consumer';
import { IntakeJobModel } from './intake-queue.models';
import {
  IntegrationDetailModel,
  IntegrationFeeProfileOptionModel,
  IntegrationListArgs,
  IntegrationMarket,
  IntegrationModel,
  IntegrationPageModel,
  IntegrationSecretModel,
  IntegrationSigningSecretModel,
  IntegrationSkuModel,
  ListenStateModel,
  SaveIntegrationInput,
  SheetFetchResultModel,
  SheetHeadersModel,
  SheetResetInfoModel,
  SheetResetResultModel,
  SheetRetryResultModel,
  SkuPickerArgs,
  TestResultModel,
} from './integrations.models';

/**
 * Stores → Integrations.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE PERMISSION MODEL IS THREE GRANTS, NOT TWO
 * ─────────────────────────────────────────────────────────────────────────────
 * Every other section splits `.view` / `.manage`. This one adds a third, and
 * the reason is that an integration is a MERCHANT'S OWN property, unlike a
 * country or a fee profile:
 *
 *   integrations.view    — see and edit MY OWN connections. Every merchant has
 *                          it. It is not a staff grant.
 *   integrations.manage  — create, edit, toggle, rotate. Also merchant-held:
 *                          managing his own store connection is the ordinary
 *                          use of this screen, not an administrative act.
 *   integrations.viewAll — see and act on EVERYBODY'S. Staff only.
 *
 * Without the third grant, `.view` would have to mean "the whole platform's
 * integrations" for staff and "mine" for merchants — one key with two meanings
 * decided by role, which is how a support agent ends up reading a merchant's
 * webhook configuration because someone added a role and did not think about
 * it. The scope decision lives in `IntegrationsService.scopeFor`, in one place,
 * and it keys off `viewAll` alone.
 *
 * NOTHING HERE IS PUBLIC. A connection carries a store's identity and its
 * product scope, and the webhook URL is a live credential. There is no
 * anonymous query on this resolver and there must never be one.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class IntegrationsResolver {
  constructor(
    private readonly service: IntegrationsService,
    private readonly verify: IntegrationVerifyService,
    private readonly google: GoogleOAuthService,
    private readonly poller: GoogleSheetPollerService,
    private readonly intake: IntakeQueueService,
    private readonly intakeConsumer: IntakeQueueConsumer,
    private readonly block: IntegrationBlockService,
  ) {}

  @Query(() => IntegrationPageModel)
  @Permissions('integrations.view')
  integrations(
    @Args() args: IntegrationListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationPageModel> {
    return this.service.list(args, me.id);
  }

  @Query(() => IntegrationDetailModel)
  @Permissions('integrations.view')
  integration(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationDetailModel> {
    return this.service.detail(id, me.id);
  }

  /**
   * The wizard's Profile Fees picker.
   *
   * `integrations.manage`, NOT `profile-fees.view` — a merchant configuring his
   * own store holds the former and not the latter. The service returns only
   * PUBLIC profiles to a non-staff caller; staff also see private ones.
   */
  @Query(() => [IntegrationFeeProfileOptionModel])
  @Permissions('integrations.manage')
  integrationFeeProfiles(
    @Args('market', { type: () => IntegrationMarket })
    market: IntegrationMarket,
    @Args('countryId', { type: () => Int }) countryId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationFeeProfileOptionModel[]> {
    return this.service.feeProfileOptions(market, countryId, me.id);
  }

  /**
   * The product picker, server-filtered.
   *
   * A query rather than a client-side filter over "all products": the legal set
   * depends on country, market AND owner, and only the server can be trusted to
   * intersect those three. Bounded by `limit` (max 200) because it feeds a
   * type-ahead, not an export.
   */
  @Query(() => [IntegrationSkuModel])
  @Permissions('integrations.view')
  integrationSkuPicker(
    @Args() args: SkuPickerArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationSkuModel[]> {
    return this.service.skuPicker(args, me.id);
  }

  /**
   * Create or update. Returns the webhook URL WITH its token on create — the
   * only moment that value exists outside the merchant's clipboard.
   * `webhookUrl` is empty on update and for pull integrations.
   */
  @Mutation(() => IntegrationSecretModel)
  @Permissions('integrations.manage')
  saveIntegration(
    @Args('input') input: SaveIntegrationInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationSecretModel> {
    return this.service.save(input, me.id);
  }

  /** OPERATORS ONLY: hard-block the webhook at the door (112). */
  @Mutation(() => Boolean)
  @Permissions('integrations.manage')
  async disableIntegration(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.service.assertOperator(me.id);
    await this.block.disable(id, 'manual', me.id);
    return true;
  }

  /** OPERATORS ONLY: lift the block. The integration returns to unverified. */
  @Mutation(() => Boolean)
  @Permissions('integrations.manage')
  async enableIntegration(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.service.assertOperator(me.id);
    await this.block.enable(id, me.id);
    return true;
  }

  @Mutation(() => IntegrationModel)
  @Permissions('integrations.manage')
  toggleIntegration(
    @Args('id', { type: () => ID }) id: string,
    @Args('status') status: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationModel> {
    return this.service.toggle(id, status, me.id);
  }

  /**
   * Issue a new webhook URL and kill the old one in the same statement.
   *
   * `.manage` and not a separate grant: whoever may reconfigure the connection
   * may already point it anywhere, so rotating its URL grants nothing further.
   */
  @Mutation(() => IntegrationSecretModel)
  @Permissions('integrations.manage')
  rotateIntegrationSecret(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationSecretModel> {
    return this.service.rotateSecret(id, me.id);
  }

  /** Issue/replace the request-signing secret (Custom only). Shown once. */
  @Mutation(() => IntegrationSigningSecretModel)
  @Permissions('integrations.manage')
  rotateIntegrationSigningSecret(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationSigningSecretModel> {
    return this.service.rotateSigningSecret(id, me.id);
  }

  /** 134 — open the 60-second live check of a new Shopify connection. */
  @Mutation(() => ListenStateModel)
  @Permissions('integrations.manage')
  async startIntegrationListen(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ListenStateModel> {
    await this.service.assertVisible(id, me.id);
    return this.verify.startListen(id);
  }

  @Query(() => ListenStateModel)
  @Permissions('integrations.manage')
  async integrationListenState(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ListenStateModel> {
    await this.service.assertVisible(id, me.id);
    return this.verify.listenState(id);
  }

  @Mutation(() => Boolean)
  @Permissions('integrations.manage')
  async stopIntegrationListen(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.service.assertVisible(id, me.id);
    await this.verify.stopListen(id);
    return true;
  }

  /**
   * Test Connection.
   *
   * A MUTATION, not a query, and deliberately so: on success it claims the shop
   * domain, stamps `verifiedAt` and can bring the connection live. Calling that
   * a query would put a state change behind a verb the client is entitled to
   * retry, prefetch, or cache.
   */
  @Mutation(() => TestResultModel)
  @Permissions('integrations.manage')
  testIntegration(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<TestResultModel> {
    return this.verify.test(id, me.id);
  }

  /**
   * Read row 1 of a linked sheet so the wizard can PRE-FILL the column mapping
   * from real names instead of the merchant typing each one. Doubles as the
   * pre-save "can this account open this sheet?" check.
   *
   * `integrations.manage` (merchant-held) — same grant that saves the mapping.
   * The Google account must belong to the caller (or the caller is staff).
   */
  @Query(() => SheetHeadersModel)
  @Permissions('integrations.manage')
  async integrationSheetHeaders(
    @Args('googleAccountId', { type: () => ID }) googleAccountId: string,
    @Args('spreadsheetId', { type: () => String }) spreadsheetId: string,
    @Args('sheetName', { type: () => String, nullable: true })
    sheetName: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SheetHeadersModel> {
    const accountId = BigInt(googleAccountId);
    await this.service.assertGoogleAccountVisible(accountId, me.id);
    return this.google.readSheetHeaders(
      accountId,
      spreadsheetId,
      sheetName?.trim() || null,
    );
  }

  /**
   * Pull a Google Sheet connection NOW instead of waiting for the 10-minute
   * poll. `integrations.fetch` — a supervisory grant admins hold by default and
   * merchants do not. No-op with a clear message on a non-sheet connection.
   */
  @Mutation(() => SheetFetchResultModel)
  @Permissions('integrations.fetch')
  async fetchIntegrationSheet(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SheetFetchResultModel> {
    const row = await this.service.assertVisible(id, me.id);
    if (row.type !== 'google_sheet') {
      return {
        ok: false,
        message: 'Fetch is for Google Sheet connections only.',
        scanned: 0,
        enqueued: 0,
        duplicates: 0,
        skippedCount: 0,
      };
    }
    const s = await this.poller.pollIntegration(id, `manual:${me.id}`);
    // A manual fetch expects to SEE its orders, not wait a minute for the tick.
    if (s.enqueued > 0) this.intakeConsumer.kick();
    return {
      ok: s.ok,
      message: s.message,
      scanned: s.scanned,
      enqueued: s.enqueued,
      duplicates: s.duplicates,
      skippedCount: s.skipped.length,
    };
  }

  /**
   * "Retry failed rows" (054) — blank the in-sheet `fetch_status` cell of every
   * row this Google Sheet connection currently has stamped 'failed', so the
   * next sync re-reads and re-imports them. Same `integrations.fetch` grant as
   * a manual pull; a no-op with a clear message on a non-sheet connection.
   */
  @Mutation(() => SheetRetryResultModel)
  @Permissions('integrations.fetch')
  async retryIntegrationSheetRows(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SheetRetryResultModel> {
    const row = await this.service.assertVisible(id, me.id);
    if (row.type !== 'google_sheet') {
      return {
        cleared: 0,
        message: 'Retry is for Google Sheet connections only.',
      };
    }
    const r = await this.poller.clearFailedRows(id);
    if (r.cleared > 0) this.intakeConsumer.kick();
    return r;
  }

  /**
   * Admin "Reset" pop-up data: the sync cursor, where the sheet ends, and a few
   * cells of the latest row read. `integrations.reset` (admin only). Cache
   * policy: none — a cold, admin-only read that must show the live cursor.
   */
  @Query(() => SheetResetInfoModel)
  @Permissions('integrations.reset')
  async integrationSheetResetInfo(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SheetResetInfoModel> {
    const row = await this.service.assertVisible(id, me.id);
    if (row.type !== 'google_sheet') {
      throw new BadRequestException('Reset is for Google Sheet connections only.');
    }
    return this.poller.resetInfo(id);
  }

  /**
   * Admin "Reset": move the sync cursor to `row`, optionally wiping the tab down
   * to its header first (`cleanup` ⇒ the cursor is forced back to the start).
   * Setting the cursor it already has is a no-op.
   */
  @Mutation(() => SheetResetResultModel)
  @Permissions('integrations.reset')
  async resetIntegrationSheet(
    @Args('id', { type: () => ID }) id: string,
    @Args('row', { type: () => Int }) row: number,
    @Args('cleanup', { type: () => Boolean }) cleanup: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SheetResetResultModel> {
    const found = await this.service.assertVisible(id, me.id);
    if (found.type !== 'google_sheet') {
      throw new BadRequestException('Reset is for Google Sheet connections only.');
    }
    if (!Number.isInteger(row) || row < 0 || row > 10_000_000) {
      throw new BadRequestException('Enter a row number between 0 and 10,000,000.');
    }
    if (cleanup && row !== 1) {
      throw new BadRequestException(
        'A cleaned-up sheet must restart from the first row.',
      );
    }
    return this.poller.resetCursor(id, row, cleanup);
  }

  /**
   * The per-connection intake log — the merchant-facing slice of the "secret"
   * admin queue (047). Same rows, scoped hard to ONE integration the caller
   * owns (or any, for staff), read-only, newest first. Backs the "Logs" popup
   * so a merchant can finally see what each sync received and why a row failed.
   */
  @Query(() => [IntakeJobModel])
  @Permissions('integrations.view')
  async integrationIntakeLog(
    @Args('integrationId', { type: () => ID }) integrationId: string,
    @Args('limit', { type: () => Int, nullable: true, defaultValue: 25 })
    limit: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntakeJobModel[]> {
    await this.service.assertVisible(integrationId, me.id);
    const page = await this.intake.list({
      page: 1,
      perPage: Math.min(Math.max(limit ?? 25, 1), 100),
      integrationId,
    });
    return page.rows;
  }
}
