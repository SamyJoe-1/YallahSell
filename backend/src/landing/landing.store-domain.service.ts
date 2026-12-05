import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Resolver as DnsResolver } from 'node:dns/promises';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { AppException } from '../common/errors/app.exception';
import { LandingService } from './landing.service';
import { StoreDomainProvisioner } from './store-domain.provisioner';
import { CloudflareError, StoreDomainCloudflare, type CfHostname } from './store-domain.cloudflare';
import {
  assertCustomHost,
  cnameName,
  customDomainUrl,
  HostError,
  looksLikeApex,
  normaliseHost,
  ownershipToken,
  ownershipTxtName,
  slugFromSubdomain,
  storeCnameTarget,
  domainsEnabled,
  storeHomeUrl,
  subdomainUrl,
} from './store-domain.host';
import type { StoreDomainInfoModel, StoreHostModel } from './landing.store.models';

type DomainRow = {
  id: bigint;
  storeId: bigint;
  hostname: string;
  cfId: string | null;
  verifyToken: string | null;
  status: 'pending' | 'active' | 'failed';
  sslStatus: string | null;
  lastError: string | null;
  checkedAt: Date | null;
  verifiedAt: Date | null;
  createdAt: Date;
};

/**
 * 090 — My Store → Domain.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE WHOLE FLOW
 * ═════════════════════════════════════════════════════════════════════════════
 *   connect(host)  validate → row `pending` → Cloudflare custom hostname
 *   check()        our own DNS lookup (friendly hint) + Cloudflare status
 *                  → `active` when CF says hostname + SSL are active
 *                    (no CF configured: when the CNAME resolves to our target)
 *   remove()       delete CF hostname, then the row
 *   cron           pending rows every 5 min for 3 days (then `failed`; the
 *                  seller can press Check again), active rows once a day so
 *                  a domain whose CNAME was deleted stops being "active".
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (§5.1)
 * ═════════════════════════════════════════════════════════════════════════════
 *   key   `cat:lp:v{N}:host:{host}` — Host header → {slug, primaryUrl} | null.
 *         Read by the storefront's proxy on every store-host request (and it
 *         keeps its own 60s in-process copy on top).
 *   TTL   6h, the `lp` tier. Negative answers are cached too — random hosts
 *         pointed at us must not reach MySQL more than once per window.
 *   inval every domain write bumps `lp` (same namespace the store payload
 *         lives in: `homeUrl` changes with the domain) + publishes
 *         `landing:page` for the storefront's own tier.
 *   The dashboard's `info()` is NOT cached: one person, rare, must show the
 *   result of the Check he just pressed.
 *
 * Concurrency: `uq_sd_host` decides "who owns this domain" (two sellers racing
 * for the same host → one insert wins, the other gets a conflict), and
 * `uq_sd_store` makes "one domain per store" structural.
 */
@Injectable()
export class LandingStoreDomainService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LandingStoreDomainService.name);
  private static readonly NS = 'lp';
  private static readonly TTL = 6 * 60 * 60;
  private static readonly TICK_MS = 5 * 60_000;
  /** A pending domain gives up (→ failed) after this long without going live. */
  private static readonly PENDING_MAX_MS = 3 * 86_400_000;
  /** The Check button: at most one real check per store per this window. */
  private static readonly CHECK_COOLDOWN_MS = 10_000;
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly dns = new DnsResolver({ timeout: 3000, tries: 2 });

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly activity: ActivityService,
    private readonly storefront: StorefrontPublisherService,
    private readonly landing: LandingService,
    private readonly cf: StoreDomainCloudflare,
    private readonly provisioner: StoreDomainProvisioner,
  ) {
    // Public resolvers, not the box's: we want what the WORLD sees, not a
    // stale local cache from before the seller added his record.
    this.dns.setServers(['1.1.1.1', '8.8.8.8']);
  }

  onModuleInit(): void {
    if (!domainsEnabled()) return; // feature off — nothing to re-check
    this.timer = setInterval(() => void this.tick(), LandingStoreDomainService.TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /* ══════════════════════════════════════════════════════════════════════
   * PUBLIC — the storefront asks "which store is this Host?"
   * ══════════════════════════════════════════════════════════════════════ */

  async resolveHost(raw: string): Promise<StoreHostModel | null> {
    const host = normaliseHost(raw);
    if (!host || !domainsEnabled()) return null;
    const v = await this.cache.version(LandingStoreDomainService.NS);
    return this.cache.getOrLoad(`cat:lp:v${v}:host:${host}`, LandingStoreDomainService.TTL, () =>
      this.loadHost(host),
    );
  }

  private async loadHost(host: string): Promise<StoreHostModel | null> {
    const sub = slugFromSubdomain(host);
    if (sub) {
      const store = await this.db.merchantStore.findFirst({
        where: { slug: sub, active: true },
        select: { slug: true, domain: { select: { hostname: true, status: true } } },
      });
      if (!store) return null;
      return { slug: store.slug, homeUrl: storeHomeUrl(store.slug, store.domain) };
    }
    // A custom domain serves while pending too: the seller claimed it, and a
    // CNAME that already points at us should show his store the moment he
    // adds it, not after the next check. It becomes CANONICAL only once active.
    const row = await this.db.storeDomain.findUnique({
      where: { hostname: host },
      select: {
        status: true,
        hostname: true,
        verifiedAt: true,
        store: { select: { slug: true, active: true } },
      },
    });
    // 103 — never serve a host whose ownership was not proven by TXT: an
    // unproven claim is exactly a squat / dangling-CNAME takeover attempt.
    if (!row || row.status === 'failed' || !row.verifiedAt || !row.store.active) return null;
    return { slug: row.store.slug, homeUrl: storeHomeUrl(row.store.slug, row) };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * DASHBOARD
   * ══════════════════════════════════════════════════════════════════════ */

  async info(actorId: bigint, merchantId?: string, storeId?: string): Promise<StoreDomainInfoModel> {
    const owner = await this.scopeFor(actorId, merchantId);
    const store = await this.db.merchantStore.findFirst({
      where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
      orderBy: { id: 'asc' },
      select: { slug: true, domain: true },
    });
    return this.toInfo(store?.slug ?? null, (store?.domain as DomainRow | null) ?? null);
  }

  async connect(rawHost: string, actorId: bigint, merchantId?: string, storeId?: string): Promise<StoreDomainInfoModel> {
    this.assertEnabled();
    const owner = await this.landing.ownerFor(actorId, merchantId);
    let host: string;
    try {
      host = assertCustomHost(rawHost);
    } catch (e) {
      if (e instanceof HostError) throw AppException.validation(e.message);
      throw e;
    }
    const store = await this.db.merchantStore.findFirst({
      where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
      orderBy: { id: 'asc' },
      select: { id: true, slug: true, domain: true },
    });
    if (!store) throw AppException.validation('Set up your store first.');
    if (store.domain) {
      if (store.domain.hostname === host) return this.check(actorId, merchantId, true, storeId);
      throw AppException.conflict('Remove your current domain before connecting another one.');
    }

    const token = ownershipToken(store.id, host);
    const create = () =>
      this.db.storeDomain.create({
        data: { storeId: store.id, hostname: host, verifyToken: token },
      });
    try {
      await create();
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e;
      // 103 — the host is claimed by another store. A PROVEN claim is final.
      // An unproven one (a squat, or a seller who never finished) yields to
      // whoever proves ownership by TXT — never to whoever typed it first.
      await this.takeOverUnproven(host, store.id, token);
      await create();
    }
    // Cloudflare / nginx provisioning happens in `refresh`, and only once the
    // TXT ownership proof passes — an unproven host never gets a certificate.

    await this.afterWrite();
    this.activity.record({
      action: 'store.domain.connected',
      entityType: 'store',
      entityId: String(owner),
      entityLabel: host,
      summary: `Connected domain ${host} to store ${store.slug}`,
      actorId,
    });
    // First check right away: a seller who added the CNAME BEFORE typing the
    // domain should see "Connected" without pressing anything.
    return this.check(actorId, merchantId, true, storeId);
  }

  async check(actorId: bigint, merchantId?: string, force = false, storeId?: string): Promise<StoreDomainInfoModel> {
    const owner = await this.landing.ownerFor(actorId, merchantId);
    const store = await this.db.merchantStore.findFirst({
      where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
      orderBy: { id: 'asc' },
      select: { slug: true, domain: true },
    });
    if (!store?.domain) throw AppException.validation('Connect a domain first.');
    let row = store.domain as DomainRow;
    const fresh =
      row.checkedAt && Date.now() - row.checkedAt.getTime() < LandingStoreDomainService.CHECK_COOLDOWN_MS;
    if (!fresh || force) row = await this.refresh(row);
    return this.toInfo(store.slug, row);
  }

  async remove(actorId: bigint, merchantId?: string, storeId?: string): Promise<StoreDomainInfoModel> {
    const owner = await this.landing.ownerFor(actorId, merchantId);
    const store = await this.db.merchantStore.findFirst({
      where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
      orderBy: { id: 'asc' },
      select: { slug: true, domain: true },
    });
    if (!store?.domain) return this.toInfo(store?.slug ?? null, null);
    const row = store.domain as DomainRow;
    if (row.cfId && this.cf.enabled) {
      try {
        await this.cf.remove(row.cfId);
      } catch (e) {
        // Keep the row so the seller can retry: deleting it while CF still
        // holds the hostname would orphan a billed custom hostname.
        this.logger.error(`remove ${row.hostname}: ${(e as Error).message}`);
        throw AppException.validation('We could not disconnect the domain right now. Please try again in a minute.');
      }
    }
    await this.db.storeDomain.deleteMany({ where: { id: row.id } });
    void this.provisioner.deprovision(row.hostname);
    await this.afterWrite();
    this.activity.record({
      action: 'store.domain.removed',
      entityType: 'store',
      entityId: String(owner),
      entityLabel: row.hostname,
      summary: `Removed domain ${row.hostname} from store ${store.slug}`,
      actorId,
    });
    return this.toInfo(store.slug, null);
  }

  /* ══════════════════════════════════════════════════════════════════════
   * THE CHECK
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * 103 — another store holds `host` without proof. Hand it over only when
   * the challenger's own TXT token is live in the domain's DNS.
   */
  private async takeOverUnproven(host: string, storeId: bigint, token: string): Promise<void> {
    const held = (await this.db.storeDomain.findUnique({ where: { hostname: host } })) as DomainRow | null;
    if (!held) return; // released in between — the retry will just insert
    if (held.verifiedAt) {
      throw AppException.conflict('That domain is already connected to another store.');
    }
    if (!(await this.txtProven(host, token))) {
      throw AppException.conflict(
        `Another store has started connecting this domain but has not proven it owns it. ` +
          `If it is yours, add a TXT record named ${ownershipTxtName(host)} with the value ${token}, then press Connect again.`,
      );
    }
    if (held.cfId && this.cf.enabled) {
      await this.cf.remove(held.cfId).catch((e) =>
        this.logger.warn(`takeover ${host}: CF remove failed: ${(e as Error).message}`),
      );
    }
    await this.db.storeDomain.deleteMany({ where: { id: held.id, verifiedAt: null } });
    this.logger.warn(`Domain ${host} taken over from store ${held.storeId} by proven owner store ${storeId}`);
  }

  /** True when `_yallahsell-verify.<host>` carries `token` (world DNS). */
  private async txtProven(host: string, token: string): Promise<boolean> {
    try {
      const records = await this.dns.resolveTxt(ownershipTxtName(host));
      return records.some((chunks) => chunks.join('').trim() === token);
    } catch {
      return false;
    }
  }

  /** Re-derive one row's status from DNS + Cloudflare, persist, invalidate on change. */
  private async refresh(row: DomainRow): Promise<DomainRow> {
    // 103 — OWNERSHIP FIRST. Until the TXT proof is live nothing else runs:
    // no Cloudflare hostname, no certificate, no traffic (`loadHost` refuses).
    if (!row.verifiedAt) {
      const token = row.verifyToken ?? ownershipToken(row.storeId, row.hostname);
      if (!(await this.txtProven(row.hostname, token))) {
        const status = this.pendingOrFailed(row);
        const updated = (await this.db.storeDomain.update({
          where: { id: row.id },
          data: {
            status,
            verifyToken: token,
            checkedAt: new Date(),
            lastError: `Add a TXT record named ${ownershipTxtName(row.hostname)} with the value ${token} to prove you own this domain.`.slice(0, 300),
          },
        })) as DomainRow;
        if (status !== row.status) await this.afterWrite();
        return updated;
      }
      row = (await this.db.storeDomain.update({
        where: { id: row.id },
        data: { verifiedAt: new Date(), verifyToken: token },
      })) as DomainRow;
      // Serving starts now (loadHost reads verifiedAt) — flush the host map.
      await this.afterWrite();
    }

    const dns = await this.dnsCheck(row.hostname);
    let status: DomainRow['status'] = row.status;
    let sslStatus = row.sslStatus;
    let lastError: string | null = null;
    let cfId = row.cfId;

    if (this.cf.enabled) {
      try {
        let cf: CfHostname | null = cfId ? await this.cf.get(cfId) : null;
        if (!cf) {
          // Lost (deleted in the CF dashboard, or the create half-failed): recreate.
          cf = await this.cfCreateOrAdopt(row.hostname);
          cfId = cf.id;
        }
        sslStatus = cf.ssl?.status ?? null;
        const live = cf.status === 'active' && sslStatus === 'active';
        status = live ? 'active' : this.pendingOrFailed(row);
        if (!live) {
          lastError =
            dns.error ??
            cf.verification_errors?.[0] ??
            cf.ssl?.validation_errors?.[0]?.message ??
            'DNS found — waiting for the SSL certificate (usually under 15 minutes).';
        }
      } catch (e) {
        // Cloudflare down ≠ domain broken: keep the status we had.
        lastError = this.cfFriendly(e);
      }
    } else {
      // No Cloudflare: DNS pointing here is not enough, nginx must also serve
      // the host over HTTPS before we call it live.
      let ok = dns.ok;
      lastError = dns.ok ? null : dns.error;
      if (dns.ok && this.provisioner.enabled) {
        const p = await this.provisioner.provision(row.hostname);
        ok = p.ok;
        lastError = p.error;
      }
      status = ok ? 'active' : this.pendingOrFailed(row);
    }

    const updated = (await this.db.storeDomain.update({
      where: { id: row.id },
      data: {
        status,
        sslStatus,
        cfId,
        lastError: lastError?.slice(0, 300) ?? null,
        checkedAt: new Date(),
      },
    })) as DomainRow;
    if (status !== row.status) await this.afterWrite();
    return updated;
  }

  /** An active domain that stops resolving drops back to pending (it can recover). */
  private pendingOrFailed(row: DomainRow): DomainRow['status'] {
    if (row.status === 'active') return 'pending';
    // A pressed Check revives a failed row for one more cron window.
    const age = Date.now() - row.createdAt.getTime();
    return row.status === 'pending' && age > LandingStoreDomainService.PENDING_MAX_MS ? 'failed' : 'pending';
  }

  /**
   * What the world's DNS says. `ok` = the host CNAMEs to our target, or (CNAME
   * flattening at the apex) resolves to the same addresses the target does.
   */
  private async dnsCheck(host: string): Promise<{ ok: boolean; error: string | null }> {
    const target = storeCnameTarget() ?? '';
    try {
      const cnames = await this.dns.resolveCname(host).catch(() => [] as string[]);
      if (cnames.some((c) => c.toLowerCase().replace(/\.$/, '') === target)) return { ok: true, error: null };
      if (cnames.length) {
        return {
          ok: false,
          error: `Your CNAME points to ${cnames[0]} — change it to ${target}.`,
        };
      }
      const [mine, theirs] = await Promise.all([
        this.dns.resolve4(host).catch(() => [] as string[]),
        this.dns.resolve4(target).catch(() => [] as string[]),
      ]);
      if (mine.length && mine.some((ip) => theirs.includes(ip))) return { ok: true, error: null };
      if (mine.length) {
        return {
          ok: false,
          error: `We still see an A record on ${host}. If you just added the CNAME to ${target}, DNS may still be updating — check again in a few minutes. Otherwise delete the A record and add the CNAME.`,
        };
      }
      return { ok: false, error: `No DNS record found yet for ${host}. Changes can take up to an hour to appear.` };
    } catch (e) {
      this.logger.warn(`dns check ${host}: ${(e as Error).message}`);
      return { ok: false, error: 'We could not look up your DNS right now. Try again in a minute.' };
    }
  }

  private async cfCreateOrAdopt(host: string): Promise<CfHostname> {
    try {
      return await this.cf.create(host);
    } catch (e) {
      // 1406 = "Duplicate custom hostname found" — ours from an earlier,
      // half-failed attempt. Adopt it instead of failing forever.
      if (e instanceof CloudflareError && e.cfCodes.includes(1406)) {
        const existing = await this.cf.find(host);
        if (existing) return existing;
      }
      throw e;
    }
  }

  private cfFriendly(e: unknown): string {
    if (e instanceof CloudflareError && e.cfCodes.includes(1406)) {
      return 'That domain is already registered with our network. Contact support.';
    }
    return 'Our domain service is not responding right now. Please try again in a minute.';
  }

  /* ══════════════════════════════════════════════════════════════════════
   * CRON — cold path, a handful of rows per tick.
   * ══════════════════════════════════════════════════════════════════════ */

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      const due = (await this.db.storeDomain.findMany({
        where: {
          OR: [
            { status: 'pending', OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now - 4 * 60_000) } }] },
            { status: 'active', OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now - 86_400_000) } }] },
          ],
        },
        orderBy: { checkedAt: 'asc' },
        take: 50,
      })) as DomainRow[];
      for (const row of due) {
        // Claim: only the replica whose UPDATE moved `checked_at` runs it.
        const claimed = await this.db.storeDomain.updateMany({
          where: { id: row.id, checkedAt: row.checkedAt },
          data: { checkedAt: new Date() },
        });
        if (!claimed.count) continue;
        try {
          await this.refresh(row);
        } catch (e) {
          this.logger.error(`domain re-check ${row.hostname} crashed: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.logger.error(`domain cron tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /* ══════════════════════════════════════════════════════════════════════ */

  private toInfo(slug: string | null, row: DomainRow | null): StoreDomainInfoModel {
    return {
      enabled: domainsEnabled(),
      subdomainUrl: slug ? subdomainUrl(slug) : null,
      cnameTarget: storeCnameTarget(),
      homeUrl: slug ? storeHomeUrl(slug, row) : null,
      domain: row
        ? {
            hostname: row.hostname,
            status: row.status,
            sslStatus: row.sslStatus,
            lastError: row.lastError,
            checkedAt: row.checkedAt?.toISOString() ?? null,
            verifiedAt: row.verifiedAt?.toISOString() ?? null,
            txtName: ownershipTxtName(row.hostname),
            txtValue: row.verifyToken ?? ownershipToken(row.storeId, row.hostname),
            recordName: cnameName(row.hostname),
            apex: looksLikeApex(row.hostname),
          }
        : null,
    };
  }

  private assertEnabled(): void {
    if (!domainsEnabled()) {
      throw AppException.validation('Custom domains are not available yet.');
    }
  }

  private async scopeFor(actorId: bigint, requested?: string): Promise<bigint> {
    if (!requested) return actorId;
    if (!(await this.authz.hasAny(actorId, ['landing-pages.viewAll']))) return actorId;
    return this.landing.ownerFor(actorId, requested);
  }

  /** Both cache tiers (§5.1): the host map and `homeUrl` live in `lp`. */
  private async afterWrite(): Promise<void> {
    await this.cache.bumpVersion(LandingStoreDomainService.NS);
    this.storefront.publish(['landing:page']);
  }
}
