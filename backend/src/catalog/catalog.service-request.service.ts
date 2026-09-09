import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ServiceRequestInput } from './dto/catalog.inputs';

/**
 * Lead capture for the "Services" tab.
 *
 * This is the ONLY write path on the public catalog surface, which changes the
 * threat model completely: every other resolver here is a cached read that an
 * attacker can at worst make expensive, while this one inserts rows.
 *
 * Defences, in order of what actually stops abuse:
 *   1. DTO validation (length bounds, phone shape) rejects malformed input
 *      before it reaches this class — the global ValidationPipe runs with
 *      `whitelist` + `forbidNonWhitelisted`, so unknown fields are stripped.
 *   2. A DUPLICATE WINDOW here: the same phone against the same product inside
 *      DEDUPE_MINUTES returns the existing row instead of inserting. That makes
 *      a double-tapped submit button idempotent (CLAUDE.md §6) and takes the
 *      easy volume out of a naive flood.
 *   3. `productId` and `countryId` are RESOLVED FROM SLUG/CODE, never trusted
 *      as raw ids from the client. A bad slug drops to NULL rather than
 *      failing — losing a lead over a stale link is the worse outcome.
 *
 * What this deliberately does NOT do is rate-limit by IP. That belongs at the
 * edge (Caddy) or in a Throttler guard applied to the whole public surface, not
 * bolted onto one service where it would be trivially bypassed by hitting any
 * other resolver. Flagged rather than half-built.
 */
@Injectable()
export class CatalogServiceRequestService {
  private readonly logger = new Logger(CatalogServiceRequestService.name);

  /** Re-submitting the same phone for the same product inside this window is
   *  treated as the same lead, not a new one. */
  private static readonly DEDUPE_MINUTES = 10;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  async submit(
    input: ServiceRequestInput,
    userId: bigint | null,
  ): Promise<{ id: string; duplicate: boolean }> {
    // Mirrors the DB CHECK (ck_sr_service). Checked here too so the client gets
    // a clean 400 with a message rather than a constraint violation surfaced as
    // a 500 — the constraint is the backstop, not the validation.
    if (!input.wantsLogistics && !input.wantsCallcenter) {
      throw new BadRequestException(
        'Select at least one service (logistics or call centre).',
      );
    }

    const phone = normalizePhone(input.phone);

    // Slug/code → id. Never accept an id from the client for a row it does not
    // own; and never fail the submission because the reference went stale.
    const product = input.productSlug
      ? await this.db.product.findFirst({
          // findFirst, not findUnique: an archived product must not be
          // attachable to a NEW lead. The reference simply resolves to null and
          // the submission still succeeds, which is the existing contract —
          // never fail a real person's enquiry over a stale reference.
          where: { slug: input.productSlug, deletedAt: null },
          select: { id: true },
        })
      : null;

    const country = input.countryCode
      ? await this.db.country.findFirst({
          where: { code: input.countryCode.toLowerCase(), deletedAt: null },
          select: { id: true },
        })
      : null;

    const since = new Date(
      Date.now() - CatalogServiceRequestService.DEDUPE_MINUTES * 60_000,
    );
    const existing = await this.db.serviceRequest.findFirst({
      where: {
        phone,
        productId: product?.id ?? null,
        createdAt: { gte: since },
        // An archived duplicate must not suppress a fresh enquiry: someone
        // clearing old leads would otherwise silently blackhole the next one
        // from the same phone number.
        deletedAt: null,
      },
      select: { id: true },
      orderBy: { id: 'desc' },
    });
    if (existing) {
      return { id: String(existing.id), duplicate: true };
    }

    const row = await this.db.serviceRequest.create({
      data: {
        productId: product?.id ?? null,
        countryId: country?.id ?? null,
        userId,
        name: input.name.trim(),
        phone,
        email: input.email?.trim() || null,
        wantsLogistics: input.wantsLogistics,
        wantsCallcenter: input.wantsCallcenter,
        note: input.note?.trim() || null,
        locale: input.locale ?? 'en',
        source: 'product_page',
      },
      select: { id: true },
    });

    // Deliberately no PII in the log line: a lead form's whole payload is
    // personal data, and CLAUDE.md §7 puts developer detail in logs but never
    // sensitive values.
    this.logger.log(
      `service_request #${row.id} (product=${product?.id ?? 'none'}, user=${userId ?? 'guest'})`,
    );

    // The dashboard "Services Requests" list and its count are cached under the
    // `admincount` version namespace (TTL 24h — see AdminCatalogService
    // .serviceRequests). Every ADMIN-side write bumps it, but this PUBLIC insert
    // is the one that actually creates leads, and without a bump here a new
    // enquiry stays invisible on the dashboard for up to 24h. Only on a real
    // insert — the dedupe branch above returns before reaching this point, so a
    // double-tapped submit does not churn the namespace.
    await this.cache.bumpVersion('admincount');

    return { id: String(row.id), duplicate: false };
  }
}

/**
 * Keep digits and a single leading `+`. Storage is normalized so the dedupe
 * window above actually matches — "+(966) 57 047 3343" and "+966570473343" are
 * the same person, and comparing them raw would let every double-submit
 * through.
 */
function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D+/g, '');
  return (plus ? '+' : '') + digits;
}
