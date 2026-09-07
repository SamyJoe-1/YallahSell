import {
  Args,
  Field,
  ID,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GoogleOAuthService } from './google-oauth.service';

@ObjectType('GoogleAccount')
class GoogleAccountModel {
  @Field(() => ID) id!: string;
  @Field() email!: string;
  @Field(() => String, { nullable: true }) lastUsedAt!: string | null;
}

/**
 * The Google-account picker for the Sheets integration (048).
 *
 * `googleAuthorizeUrl` hands the frontend a ready consent URL (with a signed
 * `state`); the browser navigates there itself, because the API is bearer-only
 * and cannot 302 an authenticated GET. `googleAccounts` is the list the wizard
 * shows so the user re-uses a grant instead of re-consenting.
 *
 * `integrations.view` to SEE the accounts (a merchant's own), `.manage` to
 * start a new grant or drop one — the same split the rest of Integrations uses.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class GoogleOAuthResolver {
  constructor(private readonly oauth: GoogleOAuthService) {}

  @Query(() => [GoogleAccountModel])
  @Permissions('integrations.view')
  googleAccounts(
    @CurrentUser() me: AuthContextUser,
  ): Promise<GoogleAccountModel[]> {
    return this.oauth.listAccounts(me.id);
  }

  @Query(() => String, {
    description:
      'A ready Google consent URL. Navigate the browser to it; Google redirects back to /integrations/google/callback which stores the grant and bounces to `returnTo`.',
  })
  @Permissions('integrations.manage')
  googleAuthorizeUrl(
    @CurrentUser() me: AuthContextUser,
    @Args('returnTo', { type: () => String, nullable: true })
    returnTo?: string,
  ): string {
    return this.oauth.authorizeUrl(
      me.id,
      typeof returnTo === 'string' ? returnTo.slice(0, 300) : null,
    );
  }

  @Mutation(() => Boolean)
  @Permissions('integrations.manage')
  disconnectGoogleAccount(
    @CurrentUser() me: AuthContextUser,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.oauth.disconnect(me.id, BigInt(id));
  }
}
