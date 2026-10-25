import { Controller, Get, Header, HttpCode, NotFoundException, Query } from '@nestjs/common';
import { LandingStoreDomainService } from './landing.store-domain.service';

/**
 * 090 — Caddy "on-demand TLS" permission check.
 *
 * Without Cloudflare for SaaS, Caddy issues the certificate for a seller's
 * domain itself (Let's Encrypt) the first time the domain is requested. It
 * must first ask us "is this a domain you serve?" — otherwise anyone could
 * point random domains at the box and burn our certificate rate limits.
 *
 *   GET /internal/store-domain/ask?domain=shop.brand.com
 *     200 → registered store domain (pending or active)
 *     404 → anything else
 *
 * Unauthenticated by necessity (Caddy cannot hold a token) and it leaks only
 * "this host is a store", which the host itself already shows publicly.
 * Backed by `resolveHost`, which is cached — Caddy asks once per new host.
 */
@Controller('internal/store-domain')
export class StoreDomainAskController {
  constructor(private readonly domains: LandingStoreDomainService) {}

  @Get('ask')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  async ask(@Query('domain') domain?: string): Promise<{ ok: true }> {
    const hit = domain ? await this.domains.resolveHost(domain) : null;
    if (!hit) throw new NotFoundException();
    return { ok: true };
  }
}
