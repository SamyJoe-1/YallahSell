import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { ProfileService } from './profile.service';
import { SaveProfileInput, UserProfileModel } from './profile.models';
import { SOCIAL_PLATFORMS } from './social-platforms';
import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType('SocialPlatformOption')
export class SocialPlatformOptionModel {
  @Field() key!: string;
  @Field() label!: string;
  /** Shown as the field's hint, e.g. "instagram.com". Empty for a website. */
  @Field(() => [String]) hosts!: string[];
}

/**
 * The profile page's API.
 *
 * FOUR OPERATIONS, TWO GUARD SHAPES — and the split is the whole security
 * model of this feature:
 *
 *   `myProfile` / `updateMyProfile` are authenticated-only. Every signed-in
 *   user has an account page, so requiring a permission would mean granting
 *   `users.view` to everyone, which is a permission that means something else
 *   entirely (reading the staff directory).
 *
 *   `userProfile` / `adminSaveUserProfile` carry `users.view` / `users.manage`.
 *
 * The self mutations do NOT take a user id. Accepting one and then checking it
 * matches the caller is the same code with an extra way to get it wrong; the
 * service resolves the target from the token instead.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class ProfileResolver {
  constructor(private readonly profile: ProfileService) {}

  // ── Anyone signed in, about themselves ─────────────────────────────────────

  @Query(() => UserProfileModel)
  myProfile(@CurrentUser() me: AuthContextUser): Promise<UserProfileModel> {
    return this.profile.get(me.id, me.id);
  }

  @Mutation(() => ID)
  updateMyProfile(
    @Args('input') input: SaveProfileInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    // The id is dropped rather than trusted: a self mutation targets the token
    // holder, full stop. Leaving the client's value in place would make this
    // an unguarded admin endpoint the moment someone changed the service.
    return this.profile.save({ ...input, userId: undefined }, me.id);
  }

  // ── Staff, about anyone ────────────────────────────────────────────────────

  @Query(() => UserProfileModel)
  @Permissions('users.view')
  userProfile(
    @Args('userId', { type: () => ID }) userId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<UserProfileModel> {
    return this.profile.get(BigInt(userId), me.id);
  }

  @Mutation(() => ID)
  @Permissions('users.manage')
  adminSaveUserProfile(
    @Args('input') input: SaveProfileInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.profile.save(input, me.id);
  }

  /**
   * The platform list, from the server.
   *
   * The form renders one field per platform, and that list has to be the same
   * one the writes are validated against. Hardcoding it in the frontend means
   * adding Telegram in two files and shipping a form field the API rejects.
   */
  @Query(() => [SocialPlatformOptionModel])
  socialPlatforms(): SocialPlatformOptionModel[] {
    return SOCIAL_PLATFORMS.map((p) => ({
      key: p.key,
      label: p.label,
      hosts: [...p.hosts],
    }));
  }
}
