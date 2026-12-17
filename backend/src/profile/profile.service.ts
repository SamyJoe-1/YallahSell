import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { duplicateKeyIndex } from '../common/db/duplicate-key';
import { AppException } from '../common/errors/app.exception';
import { isValidTimeZone } from '../common/datetime/zoned-time';
import { resolvePhoneForSave } from '../common/phone/phone.guard';
import { ProfileSocialModel, SaveProfileInput, UserProfileModel } from './profile.models';
import { findPlatform, normalizeSocialUrl, SOCIAL_PLATFORMS } from './social-platforms';
import { ORDER_DOC_NS } from '../orders/orders.cache';

/**
 * The profile page — read and write, for oneself and for anyone else.
 *
 * ONE SERVICE FOR BOTH AUDIENCES. `/users/42` seen by an admin and "My account"
 * seen by user 42 render the same two tabs over the same columns; the only
 * difference is who is allowed to change what. Splitting it into an admin
 * service and a self-service is two implementations of one permission model,
 * and the copy that gets the next fix is never both.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   key   `auth:v{authz}:profile:u{id}` — the DB SNAPSHOT only.
 *   TTL   5 minutes.
 *   flush explicitly on every write below (both the actor's and the target's
 *         keys), and implicitly whenever the `authz` version is bumped, since
 *         the key embeds it.
 *
 * What is cached is deliberately NOT the response. `isSelf`, `canEdit`,
 * `canEditIdentity` and the PII masking are functions of THE VIEWER, and a
 * payload whose contents depend on who asked must never share a key with one
 * that asked differently — that is the cache-poisoning shape the users LIST
 * refuses to cache at all. Here the viewer-dependent part is computed per
 * request from a cached viewer-independent snapshot, so a hot profile costs one
 * Redis GET and one permission check (itself cached) rather than three queries.
 */
@Injectable()
export class ProfileService {
  private static readonly logger = new Logger(ProfileService.name);
  /**
   * 24h — same tier and same reasoning as `me()`, which this key sits beside
   * and is invalidated with (see `invalidate` below). Both hold columns of the
   * same users row; giving them different lifetimes would be two answers to
   * one question.
   */
  private static readonly TTL_SEC = 86_400;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly activity: ActivityService,
  ) {}

  private async key(userId: bigint): Promise<string> {
    const v = await this.cache.version('authz');
    return `auth:v${v}:profile:u${userId}`;
  }

  /**
   * Drop the profile snapshot AND the me() snapshot for one user, and bust the
   * admin Users screen's cache.
   *
   * The first two, always. `me()` embeds firstName, lastName and avatar, so a
   * profile edit that clears only the profile key leaves the navbar showing
   * the old name for up to two minutes — which reads as "the save did not
   * work" and produces a second save.
   *
   * The `admincount` bump is the same one `AdminCrudService.saveUser` does.
   * `AdminUsersService.list`/`.one` (the Users table and the edit-user page's
   * own "fetch the record" load) are cached under that namespace, and this
   * service writes the exact columns they render — firstName, lastName,
   * email, phone, avatar, countryCode, username, storeName. Without this bump
   * those two admin reads kept serving the pre-edit row for up to the 24h TTL
   * after every save made through the Information card (both
   * `updateMyProfile` and `adminSaveUserProfile` land here), even though the
   * DB write and this method's own two `del`s were both correct.
   */
  private async invalidate(userId: bigint): Promise<void> {
    const v = await this.cache.version('authz');
    await this.cache.del(
      `auth:v${v}:profile:u${userId}`,
      `auth:v${v}:me:u${userId}`,
      // Order timelines / logs read the name from these (ActorLabelService, 24h).
      `user:label:${userId}`,
      `user:uname:${userId}`,
    );
    await this.cache.bumpVersion('admincount');
    // The agent's name is embedded in every cached order they called.
    await this.cache.bumpVersion(ORDER_DOC_NS);
  }

  // ── Read ───────────────────────────────────────────────────────────────────

  async get(targetId: bigint, viewerId: bigint): Promise<UserProfileModel> {
    const snapshot = await this.cache.getOrLoad(
      await this.key(targetId),
      ProfileService.TTL_SEC,
      () => this.load(targetId),
    );

    const isSelf = targetId === viewerId;
    // Two independent checks, resolved in parallel — both are cached Redis GETs
    // but they are still two round trips when awaited in sequence.
    const [canManage, canViewPii] = await Promise.all([
      this.authz.hasAll(viewerId, ['users.manage']),
      this.authz.hasAll(viewerId, ['users.viewPii']),
    ]);

    // Your own PII is yours. `users.viewPii` governs reading OTHER people's
    // contact details; gating a user out of their own email address would make
    // "My account" unusable for everyone who is not an admin.
    const pii = isSelf || canViewPii;

    return {
      ...snapshot,
      firstName: pii ? snapshot.firstName : undefined,
      lastName: pii ? snapshot.lastName : undefined,
      email: pii ? snapshot.email : undefined,
      phone: pii ? snapshot.phone : undefined,
      isSelf,
      // A user always edits their own profile; anyone else needs `users.manage`.
      canEdit: isSelf || canManage,
      // …but username and email move only under `users.manage`, even for the
      // account holder. See the field comment on the model.
      canEditIdentity: canManage,
    };
  }

  /**
   * The viewer-independent half: exactly what is in the database.
   *
   * One query, not two. The socials are a bounded child set (at most one row
   * per platform, so ≤10) and Prisma resolves the include as a second statement
   * on the same connection — cheaper than a round trip issued from here, and
   * impossible to forget when a caller copies the loader.
   */
  private async load(userId: bigint): Promise<
    Omit<UserProfileModel, 'isSelf' | 'canEdit' | 'canEditIdentity'>
  > {
    const u = await this.prisma.user.findFirst({
      // `deletedAt: null` — an archived user has no profile page. Serving one
      // would make the Archive screen's "restore" look like it did nothing.
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        avatar: true,
        banner: true,
        countryCode: true,
        timezone: true,
        status: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        twoFactorEmail: true,
        createdAt: true,
        roleId: true,
        profile: { select: { storeName: true } },
        roles: { select: { roleId: true, role: { select: { name: true } } } },
        socials: { select: { platform: true, url: true } },
      },
    });
    if (!u) throw AppException.notFound('That user does not exist.');

    const roles = [...u.roles].sort((a, b) => {
      if (a.roleId === u.roleId) return -1;
      if (b.roleId === u.roleId) return 1;
      return a.role.name.localeCompare(b.role.name);
    });

    return {
      id: String(u.id),
      username: u.username,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      phone: u.phone ?? undefined,
      avatar: u.avatar ?? undefined,
      banner: u.banner ?? undefined,
      countryCode: u.countryCode ?? undefined,
      timezone: u.timezone,
      storeName: u.profile?.storeName ?? undefined,
      status: u.status,
      emailVerified: u.emailVerifiedAt !== null,
      phoneVerified: u.phoneVerifiedAt !== null,
      twoFactorEmail: u.twoFactorEmail,
      roleNames: roles.map((r) => r.role.name),
      socials: this.orderSocials(u.socials),
      createdAt: u.createdAt.toISOString(),
    };
  }

  /**
   * Order by the platform registry, not by insertion or by id.
   *
   * The icon row must not reshuffle because a user edited one link — a set of
   * icons whose positions depend on edit history is one the eye cannot learn.
   * A row whose platform is no longer in the registry is DROPPED rather than
   * rendered: the UI has no icon for it, and an unlabelled link on a profile is
   * exactly the thing this feature must not produce.
   */
  private orderSocials(
    rows: Array<{ platform: string; url: string }>,
  ): ProfileSocialModel[] {
    const byKey = new Map(rows.map((r) => [r.platform, r.url]));
    return SOCIAL_PLATFORMS.flatMap((p) => {
      const url = byKey.get(p.key);
      return url ? [{ platform: p.key, label: p.label, url }] : [];
    });
  }

  // ── Write ──────────────────────────────────────────────────────────────────

  /**
   * Save the Information tab.
   *
   * `viewerId` is the authority for every permission decision here; `input`
   * never is. A client that sends `username` without holding `users.manage`
   * gets it dropped, not an error — the field simply does not exist for them,
   * and erroring would tell an attacker which fields are worth probing.
   */
  async save(input: SaveProfileInput, viewerId: bigint): Promise<string> {
    const targetId = input.userId ? BigInt(input.userId) : viewerId;
    const isSelf = targetId === viewerId;
    const canManage = await this.authz.hasAll(viewerId, ['users.manage']);
    if (!isSelf && !canManage) throw AppException.forbidden();

    const before = await this.prisma.user.findFirst({
      where: { id: targetId, deletedAt: null },
      select: {
        id: true,
        username: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatar: true,
        banner: true,
        countryCode: true,
        timezone: true,
      },
    });
    if (!before) throw AppException.notFound('That user does not exist.');

    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    if (!firstName) throw AppException.validation('First name is required.');
    if (!lastName) throw AppException.validation('Last name is required.');

    // Identity fields: taken from the input ONLY for a manager, and only when
    // actually supplied. `undefined` means "not sent", which must not be
    // confused with "clear it" — both `username` and `email` are NOT NULL.
    const username =
      canManage && input.username !== undefined
        ? this.normalizeUsername(input.username)
        : before.username;
    const email =
      canManage && input.email !== undefined
        ? this.normalizeEmail(input.email)
        : before.email;

    // Timezone: "not sent" or blank keeps the current value (the column is NOT
    // NULL, so blank cannot mean "clear"). Validated against the runtime's own
    // zone database — this string later drives date rendering, so a made-up
    // zone must be refused here rather than crash a page later.
    const requestedTz = input.timezone?.trim();
    if (requestedTz && !isValidTimeZone(requestedTz)) {
      throw AppException.validation('That is not a valid timezone.', {
        field: 'timezone',
      });
    }
    const timezone = requestedTz || before.timezone;

    const socials = this.resolveSocials(input.socials);

    // Optional fields: `undefined` = NOT SENT ⇒ keep the stored value; an
    // empty string = cleared. The social-links save sends only names + links,
    // and used to null phone/avatar/banner/country by omission.
    const countryCode =
      input.countryCode === undefined
        ? before.countryCode
        : input.countryCode.trim().toUpperCase() || null;
    const data = {
      firstName,
      lastName,
      username,
      email,
      phone:
        input.phone === undefined
          ? before.phone
          : resolvePhoneForSave({
              raw: input.phone,
              dialCode: input.phoneDialCode,
              country: countryCode,
              current: before.phone,
            }),
      avatar: input.avatar === undefined ? before.avatar : input.avatar.trim() || null,
      banner: input.banner === undefined ? before.banner : input.banner.trim() || null,
      countryCode,
      timezone,
      ...(input.twoFactorEmail !== undefined
        ? { twoFactorEmail: input.twoFactorEmail }
        : {}),
    } satisfies Prisma.UserUpdateInput;

    // ONE transaction for the user row and the whole social set (doctrine §5).
    // Written as separate statements it is a profile that can end up with the
    // new name and the old links, and no way to tell which half failed.
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: targetId }, data });

        if (socials !== null) {
          const keep = socials.map((s) => s.platform);
          // Delete-what-is-gone, then upsert-what-remains. A blanket
          // deleteMany + createMany would churn ids and timestamps on every
          // save, so "when did they add this link" stops being answerable.
          await tx.userSocial.deleteMany({
            where: {
              userId: targetId,
              ...(keep.length ? { platform: { notIn: keep } } : {}),
            },
          });
          for (const s of socials) {
            await tx.userSocial.upsert({
              where: { userId_platform: { userId: targetId, platform: s.platform } },
              create: { userId: targetId, platform: s.platform, url: s.url },
              update: { url: s.url },
            });
          }
        }

        if (input.storeName !== undefined) {
          const storeName = input.storeName.trim() || null;
          await tx.userProfile.upsert({
            where: { userId: targetId },
            create: { userId: targetId, storeName },
            update: { storeName },
          });
        }
      });
    } catch (e) {
      // The DB is the authority on uniqueness, not the pre-check: two admins
      // claiming the same handle in the same millisecond both pass a SELECT and
      // one of them must still get a clean message instead of a driver error.
      const index = duplicateKeyIndex(e);
      if (index?.includes('email')) {
        throw AppException.conflict(`${email} is already registered.`);
      }
      if (index?.includes('username')) {
        throw AppException.conflict(`The handle “${username}” is taken.`);
      }
      throw e;
    }

    await this.invalidate(targetId);

    const diff: Record<string, [unknown, unknown]> = {};
    for (const [k, was, now] of [
      ['username', before.username, username],
      ['email', before.email, email],
      ['firstName', before.firstName, firstName],
      ['lastName', before.lastName, lastName],
      ['phone', before.phone, data.phone],
      ['avatar', before.avatar, data.avatar],
      ['banner', before.banner, data.banner],
      ['countryCode', before.countryCode, data.countryCode],
      ['timezone', before.timezone, timezone],
    ] as const) {
      if (was !== now) diff[k] = [was, now];
    }

    this.activity.record({
      action: 'user.profile.updated',
      entityType: 'user',
      entityId: String(targetId),
      entityLabel: username,
      // An admin changing someone ELSE's handle or email is the line an
      // investigation starts from, so it is spelled out rather than left to be
      // reconstructed from the diff.
      summary: isSelf
        ? 'Updated their own profile'
        : `Updated the profile of ${username}`,
      actorId: viewerId,
      diff,
    });

    return String(targetId);
  }

  private normalizeUsername(raw: string): string {
    const v = raw.trim().toLowerCase();
    if (v.length < 3) {
      throw AppException.validation('A handle needs at least 3 characters.');
    }
    if (v.length > 60) {
      throw AppException.validation('A handle is at most 60 characters.');
    }
    // Letters, digits, dot, underscore, hyphen. The allow-list is the point:
    // this string ends up in a URL path and in activity-log labels, and a
    // slash or a space in either is a different kind of bug in each.
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(v)) {
      throw AppException.validation(
        'A handle may use letters, numbers, dots, underscores and hyphens, and must start with a letter or number.',
      );
    }
    return v;
  }

  private normalizeEmail(raw: string): string {
    const v = raw.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
      throw AppException.validation('That is not a valid email address.');
    }
    return v;
  }

  /**
   * Validate the submitted set.
   *
   * Returns `null` when the client did not send `socials` at all — meaning
   * "leave them alone" — and an array otherwise, including an empty one, which
   * means "remove every link". Collapsing those two into an empty array would
   * make any caller that omits the field silently wipe the user's links.
   */
  private resolveSocials(
    input: SaveProfileInput['socials'],
  ): Array<{ platform: string; url: string }> | null {
    if (input === undefined) return null;

    const out: Array<{ platform: string; url: string }> = [];
    const seen = new Set<string>();
    for (const row of input) {
      const platform = findPlatform(row.platform);
      // Unreachable through GraphQL (@IsIn on the input) — kept because this
      // method is the only thing standing between a platform key and a column,
      // and "the validator upstream covers it" is how that stops being true.
      if (!platform) {
        throw AppException.validation(`Unknown platform “${row.platform}”.`);
      }
      if (!row.url.trim()) continue; // cleared field ⇒ no row ⇒ no icon
      if (seen.has(platform.key)) {
        throw AppException.validation(`Two ${platform.label} links were sent.`);
      }
      seen.add(platform.key);

      const result = normalizeSocialUrl(platform, row.url);
      if ('error' in result) {
        throw AppException.validation(`${platform.label}: ${result.error}`);
      }
      out.push({ platform: platform.key, url: result.url });
    }
    return out;
  }
}
