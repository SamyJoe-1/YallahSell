import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import type { AgencyBrandingModel, AgencyContactModel } from './agency.models';

const CODE_RE = /^[A-Za-z0-9]{3,32}$/;
/** Reference tier (CLAUDE.md §5.1): freshness comes from the `agency` bump. */
const TTL_SEC = 30 * 86_400;

/**
 * Branding for `/register|login|forgot-password/<code>` and the sidebar contact
 * of a merchant under an agency.
 *
 * CACHE POLICY (§5.1):
 *  - `agency:brand:v{ver}:{codeLower}` 30d. Only POSITIVE results are cached —
 *    an unknown code is a unique-index miss, and caching arbitrary public
 *    input would let a scanner fill Redis. The resolver rate-limits per IP.
 *  - `agency:contact:v{ver}:{agencyId}` 30d.
 *  - Invalidation: `scope.bump()` on settings save / enable / disable / attach.
 */
@Injectable()
export class AgencyPublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly scope: MerchantScopeService,
  ) {}

  async branding(rawCode: string): Promise<AgencyBrandingModel | null> {
    const code = rawCode.trim();
    if (!CODE_RE.test(code)) return null;
    const ver = await this.scope.version();
    const key = `agency:brand:v${ver}:${code.toLowerCase()}`;
    const hit = await this.cache.get<AgencyBrandingModel>(key);
    if (hit) return hit;

    const ref = await this.prisma.referralCode.findUnique({
      where: { code },
      select: { ownerUserId: true },
    });
    if (!ref) return null;
    const [agency, user] = await Promise.all([
      this.prisma.agency.findUnique({
        where: { userId: ref.ownerUserId },
        select: { active: true, logoPath: true },
      }),
      this.prisma.user.findUnique({
        where: { id: ref.ownerUserId },
        select: { firstName: true, lastName: true, deletedAt: true },
      }),
    ]);
    // Any affiliate may have a branded page (I5); the logo shows when uploaded.
    if (!user || user.deletedAt) return null;
    const out: AgencyBrandingModel = {
      name: `${user.firstName} ${user.lastName}`.trim(),
      logoUrl: agency?.active ? (agency.logoPath ?? null) : null,
    };
    await this.cache.set(key, out, TTL_SEC);
    return out;
  }

  /** The contact a merchant under an ACTIVE agency sees; null otherwise. */
  async contactFor(userId: bigint): Promise<AgencyContactModel | null> {
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { agencyId: true },
    });
    const agencyId = me?.agencyId;
    if (!agencyId) return null;
    const ver = await this.scope.version();
    return this.cache.getOrLoad<AgencyContactModel | null>(
      `agency:contact:v${ver}:${agencyId}`,
      TTL_SEC,
      async () => {
        const [a, u] = await Promise.all([
          this.prisma.agency.findUnique({ where: { userId: agencyId } }),
          this.prisma.user.findUnique({
            where: { id: agencyId },
            select: { firstName: true, lastName: true },
          }),
        ]);
        if (!a || !a.active || !a.contactPhone || !u) return null;
        return {
          name: `${u.firstName} ${u.lastName}`.trim(),
          dial: a.contactDial,
          phone: a.contactPhone,
        };
      },
    );
  }
}
